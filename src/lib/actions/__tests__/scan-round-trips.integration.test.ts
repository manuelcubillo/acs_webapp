/**
 * Guards the speed of the operational scan.
 *
 * The scan is what a person waits for at the door, and its cost in production
 * is the number of consecutive database round trips. These limits fail when a
 * new sequential query slips into the path. If one is really needed, try to
 * issue it together with the others before raising a limit.
 *
 * The role guard is mocked, so its own round trips are not counted here.
 *
 * WARNING: creates and deletes real data, prefixed `__test_trips_`.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";

// `server-only` is a Next.js build guard with no standalone package.
vi.mock("server-only", () => ({}));

const testCtx = vi.hoisted(() => ({
  userId: "00000000-0000-0000-0000-000000000001",
  tenantId: "",
  role: "operator" as const,
  memberId: "__test_trips_member",
}));

vi.mock("@/lib/api/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/auth")>()),
  requireOperator: async () => testCtx,
}));

import { createTenant, deleteTenant } from "@/lib/dal/tenants";
import { createHolderType } from "@/lib/dal/holder-types";
import { addFieldDefinition } from "@/lib/dal/field-definitions";
import { createActionDefinition } from "@/lib/dal/actions";
import { createHolder } from "@/lib/dal/holders";
import { enablePresenceControl } from "@/lib/server/presence/provisioning";
import { executeScanWithAutoActionsAction } from "@/lib/actions/holders";
import { countRoundTrips } from "@/test/count-round-trips";

const PREFIX = "__test_trips_";

beforeAll(async () => {
  const tenant = await createTenant({ name: `${PREFIX}T` });
  testCtx.tenantId = tenant.id;

  // No auto-actions.
  const plain = await createHolderType(tenant.id, { name: `${PREFIX}plain` });
  await createHolder(plain.id, tenant.id, `${PREFIX}0`, {});

  // One auto-action: presence, the usual setup at a gate.
  const gate = await createHolderType(tenant.id, { name: `${PREFIX}gate` });
  await enablePresenceControl(tenant.id, gate.id);
  await createHolder(gate.id, tenant.id, `${PREFIX}1`, {});

  // Two auto-actions.
  const both = await createHolderType(tenant.id, { name: `${PREFIX}both` });
  const visits = await addFieldDefinition(both.id, {
    name: "visits",
    label: "Visits",
    fieldType: "number",
  });
  await createActionDefinition(both.id, tenant.id, {
    name: "Count visit",
    actionType: "increment",
    targetFieldDefinitionId: visits.id,
    config: { amount: 1 },
    isAutoExecute: true,
  });
  await enablePresenceControl(tenant.id, both.id);
  await createHolder(both.id, tenant.id, `${PREFIX}2`, {});
});

afterAll(() => deleteTenant(testCtx.tenantId));

describe("consecutive database round trips of a scan", () => {
  it.each([
    { actions: 0, maxWaits: 5 },
    { actions: 1, maxWaits: 10 },
    { actions: 2, maxWaits: 16 },
  ])("with $actions auto-actions waits at most $maxWaits times", async ({ actions, maxWaits }) => {
    const { result, statements, waits } = await countRoundTrips(() =>
      executeScanWithAutoActionsAction(`${PREFIX}${actions}`),
    );
    console.info(`[scan] ${actions} auto-actions: ${statements} statements, ${waits} waits`);

    if (!result.success) throw new Error(result.error);
    expect(result.data.autoActions).toHaveLength(actions);
    expect(result.data.autoActions.every((a) => a.success)).toBe(true);
    expect(waits).toBeLessThanOrEqual(maxWaits);
  });
});
