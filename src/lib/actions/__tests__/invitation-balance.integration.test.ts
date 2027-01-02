/**
 * Integration tests for the insufficient-balance gate (rule R3) of the
 * invitation tenant.
 *
 * They run the real server actions and the external route against a real
 * Postgres, because the rule spans the strategy, `executeAction`, the override
 * policy and the scan notice.
 *
 * The strategy matches fields and actions by UUID, so the fixture inserts the
 * ids of `INVITATION_CONFIG` directly instead of letting the DAL generate them.
 *
 * WARNING: creates and deletes real data, prefixed `__test_invbal_`.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";

// `server-only` is a Next.js build guard with no standalone package.
vi.mock("server-only", () => ({}));

const testCtx = vi.hoisted(() => ({
  userId: "00000000-0000-0000-0000-000000000001",
  tenantId: "",
  role: "operator" as const,
  memberId: "__test_invbal_member",
}));

vi.mock("@/lib/api/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/auth")>()),
  requireOperator: async () => testCtx,
}));

import { and, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import {
  actionDefinitions,
  actionLogs,
  fieldDefinitions,
  holders,
  tenants,
} from "@/lib/db/schema";
import { createTenant, deleteTenant } from "@/lib/dal/tenants";
import { createHolderType } from "@/lib/dal/holder-types";
import { createHolder, getHolderByCode } from "@/lib/dal/holders";
import { upsertDashboardSettings } from "@/lib/dal/dashboard-settings";
import { INVITATION_CONFIG } from "@/lib/action-strategies/invitation-strategy";
import { INVITATION_BALANCE_MESSAGES, LIFECYCLE_SCAN_MESSAGES } from "@/lib/validation/messages";
import type { ScanValidationResult } from "@/lib/validation/scan-validator";
import {
  executeScanWithAutoActionsAction,
  getHolderByCodeAction,
} from "@/lib/actions/holders";
import { executeActionAction } from "@/lib/actions/actions";
import { POST as apiExecute } from "@/app/api/holders/[code]/actions/[actionDefinitionId]/execute/route";

const PREFIX = "__test_invbal_";
const REASON = INVITATION_BALANCE_MESSAGES.insufficient;
const {
  invitationsFieldId,
  halfInvitationFieldId,
  purchaseModeFieldId,
  guestEntryActionId,
  guestExitActionId,
} = INVITATION_CONFIG;

let holderTypeId: string;
let otherTypeId: string;
let sequence = 0;

/** Create a holder with the given balances; an omitted one has no stored value. */
function makeHolder(balances: {
  invitations?: number;
  half?: number;
  purchase?: boolean;
} = {}) {
  sequence += 1;
  return createHolder(holderTypeId, testCtx.tenantId, `${PREFIX}${sequence}`, {
    ...(balances.invitations !== undefined && { [invitationsFieldId]: balances.invitations }),
    ...(balances.half !== undefined && { [halfInvitationFieldId]: balances.half }),
    ...(balances.purchase !== undefined && { [purchaseModeFieldId]: balances.purchase }),
  });
}

/** Both counters as stored now; an unset one reads as null. */
async function balancesOf(code: string) {
  const { fields } = await getHolderByCode(code, testCtx.tenantId);
  const read = (id: string) => fields.find((f) => f.fieldDefinitionId === id)?.value ?? null;
  return { invitations: read(invitationsFieldId), half: read(halfInvitationFieldId) };
}

/** Logged executions (never scans) of a holder. */
const actionRows = (holderId: string) =>
  db
    .select()
    .from(actionLogs)
    .where(and(eq(actionLogs.holderId, holderId), eq(actionLogs.logType, "action")));

const setOverride = (allow: boolean) =>
  upsertDashboardSettings(testCtx.tenantId, { allowOverrideOnError: allow });

const setStrategy = (scanStrategy: string) =>
  db.update(tenants).set({ scanStrategy }).where(eq(tenants.id, testCtx.tenantId));

/** The failed checks an operator would see. */
const notices = (result: ScanValidationResult) =>
  result.results.filter((r) => !r.passed).map((r) => [r.severity, r.message]);

beforeAll(async () => {
  const tenant = await createTenant({ name: `${PREFIX}T` });
  testCtx.tenantId = tenant.id;

  holderTypeId = (await createHolderType(tenant.id, { name: `${PREFIX}member` })).id;
  otherTypeId = (await createHolderType(tenant.id, { name: `${PREFIX}other` })).id;

  await db.insert(fieldDefinitions).values([
    { id: invitationsFieldId, holderTypeId, name: "invitations", label: "Invitaciones", fieldType: "number", position: 0 },
    { id: halfInvitationFieldId, holderTypeId, name: "half", label: "Medias", fieldType: "number", position: 1 },
    { id: purchaseModeFieldId, holderTypeId, name: "purchase", label: "Compra", fieldType: "boolean", position: 2 },
  ]);
  await db.insert(actionDefinitions).values([
    { id: guestEntryActionId, holderTypeId, name: "Entrada", actionType: "decrement", targetFieldDefinitionId: invitationsFieldId, config: { amount: 1 }, position: 0 },
    { id: guestExitActionId, holderTypeId, name: "Salida", actionType: "increment", targetFieldDefinitionId: invitationsFieldId, config: { amount: 1 }, position: 1 },
  ]);
});

beforeEach(async () => {
  await db.delete(holders).where(eq(holders.tenantId, testCtx.tenantId));
  await setStrategy("invitation");
  await setOverride(true);
});

afterAll(() => deleteTenant(testCtx.tenantId));

describe("guest entry without balance", () => {
  it.each([
    ["no stored balance", {}],
    ["both counters at zero", { invitations: 0, half: 0 }],
    ["an already negative balance", { invitations: -2, half: 0 }],
    ["purchase mode at zero", { invitations: 0, half: 0, purchase: true }],
  ])("asks for authorisation and writes nothing: %s", async (_case, balances) => {
    const holder = await makeHolder(balances);
    const before = await balancesOf(holder.code);

    const res = await executeActionAction({
      holderId: holder.id,
      actionDefinitionId: guestEntryActionId,
    });

    expect(res).toMatchObject({ success: false, code: "OVERRIDE_REQUIRED", error: REASON });
    expect(await balancesOf(holder.code)).toEqual(before);
    expect(await actionRows(holder.id)).toEqual([]);
  });

  it("lets the operator authorise it, and records why", async () => {
    const holder = await makeHolder({ invitations: 0 });

    const res = await executeActionAction({
      holderId: holder.id,
      actionDefinitionId: guestEntryActionId,
      operatorOverride: true,
      overrideValidationErrors: [REASON],
    });

    expect(res.success).toBe(true);
    expect((await balancesOf(holder.code)).invitations).toBe(-1);
    const [row] = await actionRows(holder.id);
    expect(row.metadata).toMatchObject({
      operator_override: true,
      override_validation_errors: [REASON],
      invitationSettlement: "full_spent",
    });
  });

  it("does not accept an authorisation given for something else", async () => {
    // The operator confirmed a switched-off holder without being told about the
    // balance: that confirmation must not spend an invitation nobody has.
    const holder = await makeHolder({ invitations: 0 });
    await db.update(holders).set({ status: "inactive" }).where(eq(holders.id, holder.id));

    const res = await executeActionAction({
      holderId: holder.id,
      actionDefinitionId: guestEntryActionId,
      operatorOverride: true,
      overrideValidationErrors: [LIFECYCLE_SCAN_MESSAGES.inactive],
    });

    expect(res).toMatchObject({ success: false, code: "OVERRIDE_REQUIRED", error: REASON });
    expect(await actionRows(holder.id)).toEqual([]);
  });

  it("blocks outright when the tenant does not allow authorising", async () => {
    await setOverride(false);
    const holder = await makeHolder({ invitations: 0 });

    for (const override of [
      {},
      { operatorOverride: true, overrideValidationErrors: [REASON] },
    ]) {
      const res = await executeActionAction({
        holderId: holder.id,
        actionDefinitionId: guestEntryActionId,
        ...override,
      });
      expect(res).toMatchObject({ success: false, code: "ACTION_BLOCKED", error: REASON });
    }
    expect(await actionRows(holder.id)).toEqual([]);
  });

  it("is refused to an external device, which has nobody to authorise it", async () => {
    const holder = await makeHolder({ invitations: 0 });

    const res = await apiExecute(
      new NextRequest("http://localhost/api/holders", {
        method: "POST",
        headers: { "x-tenant-id": testCtx.tenantId },
      }),
      { params: Promise.resolve({ code: holder.code, actionDefinitionId: guestEntryActionId }) },
    );

    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: "ACTION_BLOCKED", error: REASON });
    expect(await actionRows(holder.id)).toEqual([]);
  });
});

describe("what the gate must leave alone", () => {
  it.each([
    ["the last full invitation", { invitations: 1 }, { invitations: 0, half: null }],
    ["a half credit alone", { invitations: 0, half: 1 }, { invitations: 0, half: 0 }],
  ])("an entry paid with %s", async (_case, balances, after) => {
    const holder = await makeHolder(balances);
    const res = await executeActionAction({
      holderId: holder.id,
      actionDefinitionId: guestEntryActionId,
    });
    expect(res.success).toBe(true);
    expect(await balancesOf(holder.code)).toEqual(after);
  });

  it("an exit, whatever the balance and the override policy", async () => {
    await setOverride(false);
    const holder = await makeHolder({ invitations: -1, half: 0 });
    const res = await executeActionAction({
      holderId: holder.id,
      actionDefinitionId: guestExitActionId,
    });
    expect(res.success).toBe(true);
  });

  it("a tenant on the standard strategy", async () => {
    await setStrategy("standard");
    const holder = await makeHolder({ invitations: 0 });

    const scan = await executeScanWithAutoActionsAction(holder.code);
    if (!scan.success) throw new Error(scan.error);
    expect(notices(scan.data.finalValidationResult)).toEqual([]);

    const res = await executeActionAction({
      holderId: holder.id,
      actionDefinitionId: guestEntryActionId,
    });
    expect(res.success).toBe(true);
  });
});

describe("scan notice", () => {
  it("warns without blocking when nothing is left, even if never filled in", async () => {
    const holder = await makeHolder();
    const scan = await executeScanWithAutoActionsAction(holder.code);
    if (!scan.success) throw new Error(scan.error);

    expect(notices(scan.data.scanResult)).toEqual([["warning", REASON]]);
    expect(notices(scan.data.finalValidationResult)).toEqual([["warning", REASON]]);
    expect(scan.data).toMatchObject({ hasBlockingErrors: false, pausedForConfirmation: false });
  });

  it("appears on the refresh that follows the entry spending the last one", async () => {
    const holder = await makeHolder({ invitations: 1 });
    const read = async () => {
      const res = await getHolderByCodeAction(holder.code);
      if (!res.success) throw new Error(res.error);
      return notices(res.data.scanResult);
    };

    expect(await read()).toEqual([]);
    await executeActionAction({ holderId: holder.id, actionDefinitionId: guestEntryActionId });
    expect(await read()).toEqual([["warning", REASON]]);
  });

  it("stays silent with a half credit, and on a type without guest entry", async () => {
    const member = await makeHolder({ invitations: 0, half: 1 });
    const other = await createHolder(otherTypeId, testCtx.tenantId, `${PREFIX}other`, {});

    for (const { code } of [member, other]) {
      const scan = await executeScanWithAutoActionsAction(code);
      if (!scan.success) throw new Error(scan.error);
      expect(notices(scan.data.finalValidationResult)).toEqual([]);
    }
  });
});
