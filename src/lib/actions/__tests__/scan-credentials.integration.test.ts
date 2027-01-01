/**
 * Integration tests for credentials: what a holder presents at the door.
 *
 * Real server actions, DAL and external API routes against a real Postgres
 * (`acs_test`); only the session guards are mocked.
 *
 * Covered:
 *  1. Resolution: active, unknown, and the holder's number on its own.
 *  2. Blocked: logged, no actions, no override, resume refused.
 *  3. Holder status still rules, whichever credential is used.
 *  4. Several credentials share balance and history.
 *  5. Uniqueness and tenant isolation, including at database level.
 *  6. Creation and code change keep holder and credential in step.
 *  7. Archive, restore and purge.
 *  8. The previous application version, which only writes `holders`.
 *
 * WARNING: creates and deletes real data, prefixed `__test_cred_`.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";

// `server-only` is a Next.js build guard with no standalone package.
vi.mock("server-only", () => ({}));

const testCtx = vi.hoisted(() => ({
  userId: "",
  tenantId: "",
  role: "master" as const,
  memberId: "__test_cred_member",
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

// Forces generated codes, so a collision can be provoked on purpose.
const forcedCodes = vi.hoisted((): string[] => []);
vi.mock("@/lib/card-codes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/card-codes")>();
  return {
    ...actual,
    withGeneratedCode: <T>(tryInsert: (code: string) => Promise<T | null>) =>
      forcedCodes.length > 0
        ? actual.withGeneratedCode(tryInsert, { generate: () => forcedCodes.shift()! })
        : actual.withGeneratedCode(tryInsert),
  };
});

import { and, eq, inArray, like, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { actionLogs, credentials, holders, holderSnapshots, tenants, user } from "@/lib/db/schema";
import { createTenant } from "@/lib/dal/tenants";
import { createHolderType } from "@/lib/dal/holder-types";
import { addFieldDefinition } from "@/lib/dal/field-definitions";
import { createActionDefinition } from "@/lib/dal/actions";
import { createHolder, updateHolderCode } from "@/lib/dal/holders";
import {
  getHolderByCredential,
  getPrintableCredential,
  getScanCredentialStatus,
} from "@/lib/dal/credentials";
import { DuplicateCodeError, NotFoundError } from "@/lib/dal/errors";
import { upsertDashboardSettings } from "@/lib/dal/dashboard-settings";
import { archiveHolder, restoreHolder } from "@/lib/server/lifecycle";
import { hardDeleteArchivedHolder } from "@/lib/server/lifecycle/purge";
import { CREDENTIAL_SCAN_MESSAGES } from "@/lib/validation/messages";
import type { Tenant, HolderType } from "@/lib/dal/types";

import {
  executeScanWithAutoActionsAction,
  resolveScanCodeAction,
  resumeAutoActionsAction,
} from "@/lib/actions/holders";
import { GET as apiGetHolder } from "@/app/api/holders/[code]/route";
import { POST as apiExecute } from "@/app/api/holders/[code]/actions/[actionDefinitionId]/execute/route";

const PREFIX = "__test_cred_";
const USER_ID = `${PREFIX}user`;
const code = (suffix: string) => `${PREFIX}${suffix}`;

let tenant: Tenant;
let otherTenant: Tenant;
let holderType: HolderType;
let otherType: HolderType;
let creditsId: string;
let autoActionId: string;

const makeHolder = (suffix: string, type = holderType, owner = tenant) =>
  createHolder(type.id, owner.id, code(suffix), {});

/** Give a holder another credential. */
async function addCredential(holderId: string, identifier: string, tenantId = tenant.id) {
  const [row] = await db
    .insert(credentials)
    .values({ tenantId, holderId, identifier })
    .returning();
  return row;
}

/** Block a credential directly: the management UI is a later delivery. */
async function block(identifier: string) {
  await db
    .update(credentials)
    .set({ status: "blocked", blockedAt: new Date(), blockedBy: USER_ID, blockReason: "lost" })
    .where(and(eq(credentials.tenantId, tenant.id), eq(credentials.identifier, identifier)));
}

const credentialsOf = (holderId: string) =>
  db.select().from(credentials).where(eq(credentials.holderId, holderId));

const logsOf = (holderId: string, logType: "scan" | "action") =>
  db
    .select()
    .from(actionLogs)
    .where(and(eq(actionLogs.holderId, holderId), eq(actionLogs.logType, logType)));

/** Scan and unwrap, failing the test on an error result. */
async function scan(identifier: string) {
  const res = await executeScanWithAutoActionsAction(identifier);
  if (!res.success) throw new Error(res.error);
  return res.data;
}

const apiRequest = () =>
  new NextRequest("http://localhost/api/holders", { headers: { "x-tenant-id": tenant.id } });

const setOverride = (allow: boolean) =>
  upsertDashboardSettings(tenant.id, { allowOverrideOnError: allow });

beforeAll(async () => {
  await db
    .insert(user)
    .values({
      id: USER_ID,
      name: "Credentials Test",
      email: `${PREFIX}user@example.com`,
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoNothing();

  tenant = await createTenant({ name: `${PREFIX}Tenant` });
  otherTenant = await createTenant({ name: `${PREFIX}Other` });
  testCtx.userId = USER_ID;
  testCtx.tenantId = tenant.id;

  holderType = await createHolderType(tenant.id, { name: `${PREFIX}Type` });
  otherType = await createHolderType(otherTenant.id, { name: `${PREFIX}Type` });

  const credits = await addFieldDefinition(holderType.id, {
    name: "credits",
    label: "Credits",
    fieldType: "number",
  });
  creditsId = credits.id;
  const action = await createActionDefinition(holderType.id, tenant.id, {
    name: "Add credit",
    actionType: "increment",
    targetFieldDefinitionId: creditsId,
    config: { amount: 1 },
    isAutoExecute: true,
  });
  autoActionId = action.id;
});

beforeEach(async () => {
  forcedCodes.length = 0;
  await db.delete(holders).where(inArray(holders.tenantId, [tenant.id, otherTenant.id]));
  await setOverride(false);
});

afterAll(async () => {
  await db.delete(tenants).where(like(tenants.name, `${PREFIX}%`));
  await db.delete(user).where(eq(user.id, USER_ID));
});

// ─── 1. Resolution ───────────────────────────────────────────────────────────

describe("resolving what was read", () => {
  it("finds the holder of an active credential and logs which one was used", async () => {
    const holder = await makeHolder("R1");
    const second = await addCredential(holder.id, code("R1-second"));

    const data = await scan(code("R1-second"));

    expect(data.holder.id).toBe(holder.id);
    expect(data.credentialGate.outcome).toBe("allowed");
    const [log] = await logsOf(holder.id, "scan");
    expect(log.credentialId).toBe(second.id);
    expect(log.metadata).toEqual({ method: "operational_scan", cardCode: code("R1-second") });
  });

  it("does not find an unknown code", async () => {
    const res = await executeScanWithAutoActionsAction(code("nope"));
    expect(res.success).toBe(false);
  });

  it("never opens with the holder's number when no credential carries it", async () => {
    const holder = await makeHolder("R2");
    await db
      .update(credentials)
      .set({ identifier: code("R2-new") })
      .where(eq(credentials.holderId, holder.id));

    const res = await executeScanWithAutoActionsAction(code("R2"));

    expect(res.success).toBe(false);
    expect(await logsOf(holder.id, "scan")).toHaveLength(0);
  });

  it("resolves the informational scan page without logging anything", async () => {
    const holder = await makeHolder("R3");
    await addCredential(holder.id, code("R3-second"));

    const res = await resolveScanCodeAction(code("R3-second"));

    expect(res).toMatchObject({
      success: true,
      data: { holderCode: code("R3"), credentialGate: { outcome: "allowed" } },
    });
    expect(await logsOf(holder.id, "scan")).toHaveLength(0);
  });
});

// ─── 2. Blocked ──────────────────────────────────────────────────────────────

describe("a blocked credential", () => {
  it.each([true, false])(
    "is logged and denied, with no actions and no override (tenant override: %s)",
    async (allow) => {
      await setOverride(allow);
      const holder = await makeHolder("B1");
      await block(code("B1"));

      const data = await scan(code("B1"));

      expect(data.credentialGate).toEqual({
        outcome: "denied_blocked",
        reason: CREDENTIAL_SCAN_MESSAGES.blocked,
      });
      expect(data.pausedForConfirmation).toBe(false);
      expect(data.pendingAutoActionIds).toBeNull();
      expect(data.hasBlockingErrors).toBe(true);
      const [log] = await logsOf(holder.id, "scan");
      expect(log.metadata).toMatchObject({ credentialBlocked: true });
      expect(await logsOf(holder.id, "action")).toHaveLength(0);
    },
  );

  it("offers no override even when the holder alone would allow one", async () => {
    await setOverride(true);
    const holder = await makeHolder("B2");
    await db.update(holders).set({ status: "inactive" }).where(eq(holders.id, holder.id));
    await block(code("B2"));

    const data = await scan(code("B2"));

    expect(data.credentialGate.outcome).toBe("denied_blocked");
    expect(data.pausedForConfirmation).toBe(false);
  });

  it("leaves the holder's other credentials working", async () => {
    const holder = await makeHolder("B3");
    await addCredential(holder.id, code("B3-new"));
    await block(code("B3"));

    expect((await scan(code("B3-new"))).autoActions).toHaveLength(1);
  });

  it("cannot resume a scan that was paused before the block", async () => {
    await setOverride(true);
    const holder = await makeHolder("B4");
    await db.update(holders).set({ status: "inactive" }).where(eq(holders.id, holder.id));
    const paused = await scan(code("B4"));
    expect(paused.pausedForConfirmation).toBe(true);

    await block(code("B4"));
    const res = await resumeAutoActionsAction({
      holderCode: code("B4"),
      pendingActionIds: [autoActionId],
      overrideValidationErrors: [],
      scanLogId: paused.scanLogId,
    });

    expect(res).toMatchObject({ success: false, code: "CREDENTIAL_BLOCKED" });
    expect(await logsOf(holder.id, "action")).toHaveLength(0);
  });

  it("is reported by the informational lookup and refused by the external API", async () => {
    const holder = await makeHolder("B5");
    await block(code("B5"));

    expect(await resolveScanCodeAction(code("B5"))).toMatchObject({
      data: { credentialGate: { outcome: "denied_blocked" } },
    });

    const read = await apiGetHolder(apiRequest(), {
      params: Promise.resolve({ code: code("B5") }),
    });
    const execute = await apiExecute(apiRequest(), {
      params: Promise.resolve({ code: code("B5"), actionDefinitionId: autoActionId }),
    });
    for (const response of [read, execute]) {
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: "CREDENTIAL_BLOCKED" });
    }
    expect(await logsOf(holder.id, "action")).toHaveLength(0);
  });
});

// ─── 3. Holder status ────────────────────────────────────────────────────────

describe("holder status", () => {
  it("denies an archived holder whichever credential is used", async () => {
    const holder = await makeHolder("S1");
    await addCredential(holder.id, code("S1-second"));
    await archiveHolder(holder.id, { userId: USER_ID, tenantId: tenant.id });

    for (const identifier of [code("S1"), code("S1-second")]) {
      const data = await scan(identifier);
      expect(data.credentialGate.outcome).toBe("allowed");
      expect(data.lifecycleGate.outcome).toBe("denied_archived");
      expect(data.autoActions).toHaveLength(0);
    }
  });
});

// ─── 4. Shared state ─────────────────────────────────────────────────────────

describe("two credentials of one holder", () => {
  it("share balance and history, and add no snapshots of their own", async () => {
    const holder = await makeHolder("M1");
    const snapshots = () =>
      db.select().from(holderSnapshots).where(eq(holderSnapshots.holderId, holder.id));
    expect(await snapshots()).toHaveLength(1);

    await addCredential(holder.id, code("M1-second"));
    await block(code("M1-second"));
    await scan(code("M1-second"));
    expect(await snapshots()).toHaveLength(1);

    await db
      .update(credentials)
      .set({ status: "active", blockedAt: null, blockedBy: null, blockReason: null })
      .where(eq(credentials.identifier, code("M1-second")));
    await scan(code("M1"));
    const last = await scan(code("M1-second"));

    expect(last.holder.fields.find((f) => f.fieldDefinitionId === creditsId)?.value).toBe(2);
    expect(await logsOf(holder.id, "scan")).toHaveLength(3);
  });
});

// ─── 5. Uniqueness and isolation ─────────────────────────────────────────────

describe("uniqueness and tenant isolation", () => {
  it("allows the same identifier in two tenants but not twice in one", async () => {
    const mine = await makeHolder("U1");
    const theirs = await makeHolder("U1", otherType, otherTenant);

    expect((await getHolderByCredential(code("U1"), tenant.id)).holder.id).toBe(mine.id);
    expect((await getHolderByCredential(code("U1"), otherTenant.id)).holder.id).toBe(theirs.id);
    await expect(addCredential(mine.id, code("U1"))).rejects.toThrow();
  });

  it("never resolves another tenant's credential", async () => {
    await makeHolder("U2", otherType, otherTenant);
    await expect(getHolderByCredential(code("U2"), tenant.id)).rejects.toThrow(NotFoundError);
  });

  it("hides another tenant's printable credential and scan status", async () => {
    const holder = await makeHolder("U3");
    const { scanLogId } = await scan(code("U3"));

    expect(await getScanCredentialStatus(scanLogId!, holder.id, tenant.id)).toBe("active");
    expect(await getScanCredentialStatus(scanLogId!, holder.id, otherTenant.id)).toBeNull();
    expect(await getPrintableCredential(holder.id, otherTenant.id)).toBeNull();
  });

  it("cannot be stored against another tenant's holder", async () => {
    const theirs = await makeHolder("U4", otherType, otherTenant);
    await expect(addCredential(theirs.id, code("U4-x"), tenant.id)).rejects.toThrow();
  });
});

// ─── 6. Creation, code change, printing ──────────────────────────────────────

describe("keeping holder and credential in step", () => {
  it("creates exactly one active physical credential with the holder's code", async () => {
    const holder = await makeHolder("C1");
    expect(await credentialsOf(holder.id)).toMatchObject([
      { tenantId: tenant.id, identifier: code("C1"), type: "physical_card", status: "active" },
    ]);
  });

  it("rejects a code that is another holder's credential, leaving nothing behind", async () => {
    const holder = await makeHolder("C2");
    await addCredential(holder.id, code("C2-second"));

    await expect(makeHolder("C2-second")).rejects.toThrow(DuplicateCodeError);
    expect(
      await db.select().from(holders).where(eq(holders.code, code("C2-second"))),
    ).toHaveLength(0);
  });

  it("skips a generated code that is taken by a credential", async () => {
    const holder = await makeHolder("C3");
    await addCredential(holder.id, code("C3-taken"));
    forcedCodes.push(code("C3-taken"), code("C3-free"));

    const created = await createHolder(holderType.id, tenant.id, null, {});

    expect(created.code).toBe(code("C3-free"));
    expect(await credentialsOf(created.id)).toMatchObject([{ identifier: code("C3-free") }]);
  });

  it("moves only the credential that carried the old code", async () => {
    const holder = await makeHolder("C4");
    await addCredential(holder.id, code("C4-second"));

    await updateHolderCode(holder.id, tenant.id, code("C4-renamed"));

    const identifiers = (await credentialsOf(holder.id)).map((c) => c.identifier).sort();
    expect(identifiers).toEqual([code("C4-renamed"), code("C4-second")].sort());
  });

  it("refuses to rename onto a credential, and accepts saving the same code", async () => {
    const holder = await makeHolder("C5");
    const other = await makeHolder("C5-other");
    await addCredential(other.id, code("C5-taken"));

    await expect(
      updateHolderCode(holder.id, tenant.id, code("C5-taken")),
    ).rejects.toThrow(DuplicateCodeError);
    await expect(
      updateHolderCode(holder.id, tenant.id, code("C5")),
    ).resolves.toMatchObject({ code: code("C5") });
  });

  it("prints the newest active credential, and none when all are blocked", async () => {
    const holder = await makeHolder("C6");
    expect((await getPrintableCredential(holder.id, tenant.id))?.identifier).toBe(code("C6"));

    const replacement = await addCredential(holder.id, code("C6-new"));
    expect((await getPrintableCredential(holder.id, tenant.id))?.id).toBe(replacement.id);

    await block(code("C6"));
    await block(code("C6-new"));
    expect(await getPrintableCredential(holder.id, tenant.id)).toBeNull();
  });
});

// ─── 7. Archive, restore, purge ──────────────────────────────────────────────

describe("archive and purge", () => {
  it("keeps credentials through archive and restore, and purges them with the holder", async () => {
    const holder = await makeHolder("P1");
    const ctx = { userId: USER_ID, tenantId: tenant.id };
    await scan(code("P1"));

    await archiveHolder(holder.id, ctx);
    await restoreHolder(holder.id, ctx);
    expect(await credentialsOf(holder.id)).toHaveLength(1);

    await archiveHolder(holder.id, ctx);
    expect(await hardDeleteArchivedHolder(holder.id, tenant.id)).toBe(1);
    expect(await credentialsOf(holder.id)).toHaveLength(0);
  });
});

// ─── 8. Previous application version ─────────────────────────────────────────

describe("synchronisation for the previous version (temporary triggers)", () => {
  it("gives a credential to a holder inserted on its own", async () => {
    const [row] = await db
      .insert(holders)
      .values({ holderTypeId: holderType.id, tenantId: tenant.id, code: code("O1") })
      .returning();
    expect(await credentialsOf(row.id)).toMatchObject([{ identifier: code("O1") }]);
  });

  it("follows a code changed on the holder alone", async () => {
    const holder = await makeHolder("O2");
    await db.execute(
      sql`UPDATE holders SET code = ${code("O2-renamed")} WHERE id = ${holder.id}::uuid`,
    );
    expect(await credentialsOf(holder.id)).toMatchObject([{ identifier: code("O2-renamed") }]);
  });

  it("still fails when another holder's credential has that identifier", async () => {
    const holder = await makeHolder("O3");
    await addCredential(holder.id, code("O3-taken"));
    await expect(
      db.insert(holders).values({
        holderTypeId: holderType.id,
        tenantId: tenant.id,
        code: code("O3-taken"),
      }),
    ).rejects.toThrow();
  });
});
