/**
 * Integration tests for phase-2 scan / action behaviour by lifecycle status.
 *
 * These exercise the real server actions and the external API route handlers
 * against a real Postgres (Dockerized `acs_test`, same harness as
 * `src/lib/server/lifecycle/__tests__/lifecycle.integration.test.ts`), because
 * the behaviour under test spans the DAL, the gate and the logging rules.
 *
 * The session guards (`requireOperator` etc.) are mocked to a fixed test
 * context — there is no HTTP request in a unit runner. The external API routes
 * authenticate by the `x-tenant-id` header, so they need no mock.
 *
 * Covered:
 *  1. Operational pipeline: archived denied (scan still logged, no actions);
 *     inactive paused (override on) / blocked (override off); active runs.
 *  2. resumeAutoActionsAction: override continues + logs the lifecycle reason;
 *     archived refuses.
 *  3. Manual executeActionAction gated server-side in all cases.
 *  4. validateBeforeActionAction returns the lifecycle gate.
 *  5. External API GET / execute deny archived and block inactive.
 *  6. The informational lookup logs nothing.
 *  7. An unexpected failure of an auto-action reaches the client as a generic text.
 *
 * WARNING: creates and deletes real data, prefixed `__test_scanlc_`.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";

// `server-only` is a Next.js build guard with no standalone package; stub it so
// the DAL's photo-url helpers (transitively imported) load under the runner.
vi.mock("server-only", () => ({}));

// Shared, mutable auth context filled in beforeAll and returned by the mocked
// guards at call time.
const testCtx = vi.hoisted(() => ({
  userId: "",
  tenantId: "",
  role: "master" as const,
  memberId: "__test_scanlc_member",
}));

vi.mock("@/lib/api/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/auth")>();
  return {
    ...actual,
    requireOperator: async () => testCtx,
    requireAdmin: async () => testCtx,
    requireMaster: async () => testCtx,
  };
});

import { eq, and, like, inArray } from "drizzle-orm";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { tenants, holders, actionLogs, user } from "@/lib/db/schema";
import { createTenant } from "@/lib/dal/tenants";
import { createHolderType } from "@/lib/dal/holder-types";
import { addFieldDefinition } from "@/lib/dal/field-definitions";
import { createActionDefinition } from "@/lib/dal/actions";
import { createHolder } from "@/lib/dal/holders";
import { upsertDashboardSettings } from "@/lib/dal/dashboard-settings";
import { archiveHolder } from "@/lib/server/lifecycle";
import { StandardActionStrategy } from "@/lib/action-strategies";
import { UNEXPECTED_ERROR_MESSAGE } from "@/lib/api";
import { LIFECYCLE_SCAN_MESSAGES } from "@/lib/validation/messages";
import type { Tenant, HolderType, Holder } from "@/lib/dal/types";

import {
  executeScanWithAutoActionsAction,
  resumeAutoActionsAction,
  validateBeforeActionAction,
  getHolderByCodeAction,
} from "@/lib/actions/holders";
import { executeActionAction } from "@/lib/actions/actions";

import { GET as apiGetHolder } from "@/app/api/holders/[code]/route";
import { POST as apiExecute } from "@/app/api/holders/[code]/actions/[actionDefinitionId]/execute/route";

const PREFIX = "__test_scanlc_";
const USER_ID = `${PREFIX}user`;

let tenant: Tenant;
let holderType: HolderType;
let numberFieldId: string;
let autoActionId: string;

/**
 * Create a holder in a given status. Archived goes through the lifecycle service
 * so the trash-metadata CHECK constraint is satisfied; inactive/expired can be
 * set directly (that constraint only governs archived rows).
 */
async function makeHolder(code: string, status: Holder["status"] = "active"): Promise<Holder> {
  const holder = await createHolder(holderType.id, tenant.id, `${PREFIX}${code}`, {});
  if (status === "archived") {
    await archiveHolder(holder.id, { userId: USER_ID, tenantId: tenant.id });
  } else if (status !== "active") {
    await db.update(holders).set({ status }).where(eq(holders.id, holder.id));
  }
  const [row] = await db.select().from(holders).where(eq(holders.id, holder.id)).limit(1);
  return row;
}

/** Read this holder's non-lifecycle logs (scans and actions). */
async function scanActionLogs(holderId: string) {
  return db
    .select()
    .from(actionLogs)
    .where(
      and(eq(actionLogs.holderId, holderId), inArray(actionLogs.logType, ["scan", "action"])),
    );
}

/** Build a NextRequest carrying the tenant header the external API expects. */
function apiRequest(): NextRequest {
  return new NextRequest("http://localhost/api/holders", {
    headers: { "x-tenant-id": tenant.id },
  });
}

async function setOverride(allow: boolean) {
  await upsertDashboardSettings(tenant.id, { allowOverrideOnError: allow });
}

beforeAll(async () => {
  await db
    .insert(user)
    .values({
      id: USER_ID,
      name: "Scan Lifecycle Test",
      email: `${PREFIX}user@example.com`,
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoNothing();

  tenant = await createTenant({ name: `${PREFIX}Tenant` });
  testCtx.userId = USER_ID;
  testCtx.tenantId = tenant.id;

  holderType = await createHolderType(tenant.id, { name: `${PREFIX}Type` });

  const numberField = await addFieldDefinition(holderType.id, {
    name: "credits",
    label: "Credits",
    fieldType: "number",
  });
  numberFieldId = numberField.id;

  const action = await createActionDefinition(holderType.id, tenant.id, {
    name: "Add credit",
    actionType: "increment",
    targetFieldDefinitionId: numberFieldId,
    config: { amount: 1 },
    isAutoExecute: true,
  });
  autoActionId = action.id;
});

beforeEach(async () => {
  // Deleting holders cascades to their action_logs (phase-1 CASCADE FK), so each
  // test starts with no holders and no logs. Default override off.
  await db.delete(holders).where(eq(holders.tenantId, tenant.id));
  await setOverride(false);
});

afterAll(async () => {
  await db.delete(tenants).where(like(tenants.name, `${PREFIX}%`));
  await db.delete(user).where(eq(user.id, USER_ID));
});

// ─── 1. Operational pipeline ─────────────────────────────────────────────────

describe("executeScanWithAutoActionsAction", () => {
  it("runs auto-actions for an active holder", async () => {
    const c = await makeHolder("P1", "active");

    const res = await executeScanWithAutoActionsAction(`${PREFIX}P1`);
    expect(res.success).toBe(true);
    if (!res.success) return;

    expect(res.data.lifecycleGate.outcome).toBe("allowed");
    expect(res.data.autoActions).toHaveLength(1);
    expect(res.data.autoActions[0].success).toBe(true);
    expect(res.data.pausedForConfirmation).toBe(false);

    const logs = await scanActionLogs(c.id);
    expect(logs.filter((l) => l.logType === "scan")).toHaveLength(1);
    expect(logs.filter((l) => l.logType === "action")).toHaveLength(1);
  });

  it("hard-denies an archived holder: no actions, but the scan is still logged", async () => {
    await setOverride(true); // even with override on, archived is denied
    const c = await makeHolder("P2", "archived");

    const res = await executeScanWithAutoActionsAction(`${PREFIX}P2`);
    expect(res.success).toBe(true);
    if (!res.success) return;

    expect(res.data.lifecycleGate.outcome).toBe("denied_archived");
    expect(res.data.autoActions).toHaveLength(0);
    expect(res.data.pausedForConfirmation).toBe(false);
    expect(res.data.hasBlockingErrors).toBe(true);

    const logs = await scanActionLogs(c.id);
    expect(logs.filter((l) => l.logType === "scan")).toHaveLength(1);
    expect(logs.filter((l) => l.logType === "action")).toHaveLength(0);
  });

  it("pauses an inactive holder for override when the tenant allows it", async () => {
    await setOverride(true);
    const c = await makeHolder("P3", "inactive");

    const res = await executeScanWithAutoActionsAction(`${PREFIX}P3`);
    expect(res.success).toBe(true);
    if (!res.success) return;

    expect(res.data.lifecycleGate.outcome).toBe("requires_override");
    expect(res.data.pausedForConfirmation).toBe(true);
    expect(res.data.pendingAutoActionIds).toContain(autoActionId);
    expect(res.data.autoActions).toHaveLength(0);
    expect(
      res.data.pauseValidationErrors?.some((e) => e.rule === "lifecycle_status"),
    ).toBe(true);

    // Scan logged, but no action ran.
    const logs = await scanActionLogs(c.id);
    expect(logs.filter((l) => l.logType === "scan")).toHaveLength(1);
    expect(logs.filter((l) => l.logType === "action")).toHaveLength(0);
  });

  it("blocks an inactive holder without a modal when override is off", async () => {
    await setOverride(false);
    const c = await makeHolder("P4", "inactive");

    const res = await executeScanWithAutoActionsAction(`${PREFIX}P4`);
    expect(res.success).toBe(true);
    if (!res.success) return;

    expect(res.data.lifecycleGate.outcome).toBe("blocked");
    expect(res.data.pausedForConfirmation).toBe(false);
    expect(res.data.hasBlockingErrors).toBe(true);
    expect(res.data.autoActions).toHaveLength(0);

    const logs = await scanActionLogs(c.id);
    expect(logs.filter((l) => l.logType === "scan")).toHaveLength(1);
    expect(logs.filter((l) => l.logType === "action")).toHaveLength(0);
  });

  it("treats expired exactly like inactive", async () => {
    await setOverride(true);
    await makeHolder("P5", "expired");

    const res = await executeScanWithAutoActionsAction(`${PREFIX}P5`);
    expect(res.success).toBe(true);
    if (!res.success) return;
    expect(res.data.lifecycleGate.outcome).toBe("requires_override");
    expect(res.data.pausedForConfirmation).toBe(true);
  });
});

// ─── 2. Resume ───────────────────────────────────────────────────────────────

describe("resumeAutoActionsAction", () => {
  it("continues a lifecycle-paused flow and logs the override reason", async () => {
    await setOverride(true);
    const c = await makeHolder("R1", "inactive");

    const res = await resumeAutoActionsAction({
      holderCode: `${PREFIX}R1`,
      pendingActionIds: [autoActionId],
      overrideValidationErrors: [LIFECYCLE_SCAN_MESSAGES.inactive],
    });
    expect(res.success).toBe(true);
    if (!res.success) return;

    expect(res.data.autoActions).toHaveLength(1);
    expect(res.data.autoActions[0].success).toBe(true);

    const actions = (await scanActionLogs(c.id)).filter((l) => l.logType === "action");
    expect(actions).toHaveLength(1);
    const meta = actions[0].metadata as Record<string, unknown>;
    expect(meta.operator_override).toBe(true);
    expect(meta.override_validation_errors).toContain(LIFECYCLE_SCAN_MESSAGES.inactive);
  });

  it("refuses to resume on an archived holder", async () => {
    await setOverride(true);
    await makeHolder("R2", "archived");

    const res = await resumeAutoActionsAction({
      holderCode: `${PREFIX}R2`,
      pendingActionIds: [autoActionId],
      overrideValidationErrors: [],
    });
    expect(res.success).toBe(false);
    if (res.success) return;
    expect(res.code).toBe("HOLDER_ARCHIVED");
  });
});

// ─── 3. Manual action gate (server-side) ─────────────────────────────────────

describe("executeActionAction lifecycle gate", () => {
  it("executes on an active holder", async () => {
    const c = await makeHolder("M1", "active");
    const res = await executeActionAction({ holderId: c.id, actionDefinitionId: autoActionId });
    expect(res.success).toBe(true);
  });

  it("denies an archived holder", async () => {
    const c = await makeHolder("M2", "archived");
    const res = await executeActionAction({ holderId: c.id, actionDefinitionId: autoActionId });
    expect(res.success).toBe(false);
    if (res.success) return;
    expect(res.code).toBe("HOLDER_ARCHIVED");
  });

  it("blocks an inactive holder when override is off", async () => {
    await setOverride(false);
    const c = await makeHolder("M3", "inactive");
    const res = await executeActionAction({ holderId: c.id, actionDefinitionId: autoActionId });
    expect(res.success).toBe(false);
    if (res.success) return;
    expect(res.code).toBe("LIFECYCLE_BLOCKED");
  });

  it("requires the override flag on an inactive holder when override is on", async () => {
    await setOverride(true);
    const c = await makeHolder("M4", "inactive");

    const denied = await executeActionAction({ holderId: c.id, actionDefinitionId: autoActionId });
    expect(denied.success).toBe(false);
    if (denied.success) return;
    expect(denied.code).toBe("OVERRIDE_REQUIRED");

    const ok = await executeActionAction({
      holderId: c.id,
      actionDefinitionId: autoActionId,
      operatorOverride: true,
    });
    expect(ok.success).toBe(true);

    const actions = (await scanActionLogs(c.id)).filter((l) => l.logType === "action");
    expect(actions).toHaveLength(1);
    const meta = actions[0].metadata as Record<string, unknown>;
    expect(meta.operator_override).toBe(true);
    expect(meta.override_validation_errors).toContain(LIFECYCLE_SCAN_MESSAGES.inactive);
  });
});

// ─── 4. validateBeforeActionAction ───────────────────────────────────────────

describe("validateBeforeActionAction", () => {
  it("returns the lifecycle gate for the holder", async () => {
    await setOverride(true);
    const c = await makeHolder("V1", "inactive");
    const res = await validateBeforeActionAction(c.id);
    expect(res.success).toBe(true);
    if (!res.success) return;
    expect(res.data.lifecycleGate.outcome).toBe("requires_override");
  });
});

// ─── 5. External API ─────────────────────────────────────────────────────────

describe("external API lifecycle gate", () => {
  it("GET denies an archived holder with 403", async () => {
    await makeHolder("A1", "archived");
    const res = await apiGetHolder(apiRequest(), {
      params: Promise.resolve({ code: `${PREFIX}A1` }),
    });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe("HOLDER_ARCHIVED");
  });

  it("GET returns an inactive holder normally (200)", async () => {
    await makeHolder("A2", "inactive");
    const res = await apiGetHolder(apiRequest(), {
      params: Promise.resolve({ code: `${PREFIX}A2` }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
  });

  it("execute denies an archived holder with 403", async () => {
    await makeHolder("A3", "archived");
    const res = await apiExecute(apiRequest(), {
      params: Promise.resolve({ code: `${PREFIX}A3`, actionDefinitionId: autoActionId }),
    });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe("HOLDER_ARCHIVED");
  });

  it("execute blocks an inactive holder with 422 (no interactive override)", async () => {
    await makeHolder("A4", "inactive");
    const res = await apiExecute(apiRequest(), {
      params: Promise.resolve({ code: `${PREFIX}A4`, actionDefinitionId: autoActionId }),
    });
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.code).toBe("HOLDER_INACTIVE");
  });

  it("execute runs on an active holder (201)", async () => {
    const c = await makeHolder("A5", "active");
    const res = await apiExecute(apiRequest(), {
      params: Promise.resolve({ code: `${PREFIX}A5`, actionDefinitionId: autoActionId }),
    });
    expect(res.status).toBe(201);

    const actions = (await scanActionLogs(c.id)).filter((l) => l.logType === "action");
    expect(actions).toHaveLength(1);
  });
});

// ─── 6. Informational path logs nothing ──────────────────────────────────────

describe("informational lookup", () => {
  it("getHolderByCodeAction never logs a scan or action", async () => {
    const c = await makeHolder("I1", "active");
    const res = await getHolderByCodeAction(`${PREFIX}I1`);
    expect(res.success).toBe(true);
    expect(await scanActionLogs(c.id)).toHaveLength(0);
  });
});

// ─── 7. Unexpected failures ──────────────────────────────────────────────────

describe("an auto-action that fails unexpectedly", () => {
  it("does not hand the driver's message to the client, on scan or on resume", async () => {
    await makeHolder("E1", "active");
    // What a driver failure looks like: the SQL and its parameters in the text.
    const driverError = new Error(`Failed query: insert … params: ${numberFieldId}`);
    const strategy = vi
      .spyOn(StandardActionStrategy, "handleAction")
      .mockRejectedValue(driverError);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const scan = await executeScanWithAutoActionsAction(`${PREFIX}E1`);
      const resume = await resumeAutoActionsAction({
        holderCode: `${PREFIX}E1`,
        pendingActionIds: [autoActionId],
        overrideValidationErrors: ["forzado"],
      });

      for (const res of [scan, resume]) {
        if (!res.success) throw new Error(res.error);
        expect(res.data.autoActions[0]).toMatchObject({
          success: false,
          error: UNEXPECTED_ERROR_MESSAGE,
        });
      }
      // The cause is still on the server log.
      expect(log).toHaveBeenCalledWith(expect.any(String), driverError);
    } finally {
      strategy.mockRestore();
      log.mockRestore();
    }
  });
});
