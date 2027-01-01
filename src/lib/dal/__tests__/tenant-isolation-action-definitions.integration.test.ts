/**
 * Integration tests for tenant isolation on action definitions and the action log.
 *
 * `action_definitions` reach their tenant only through
 * `holder_type_id → holder_types.tenant_id`, so a missing join lets a master of
 * tenant A read or change tenant B's actions with nothing failing. A foreign
 * auto-action is the worst case: created with `isAutoExecute: true` on B's
 * holder type, it would run on every operational scan of that type. Retiring
 * B's system presence toggle is the other one. `action_logs` carries its own
 * `tenant_id`, and a holder UUID alone must not open another tenant's log.
 * These tests are the evidence that the predicates are there.
 *
 * For each function: a denial case (tenant A passes one of B's ids → the same
 * outcome as an unknown id, and B's rows read back unchanged) and a positive
 * control (the owner tenant succeeds).
 *
 * Covered:
 *  a. createActionDefinition refuses another tenant's holder type and writes no action.
 *  b. updateActionDefinition refuses another tenant's action, system or not;
 *     the owner's own system action is refused with ForbiddenOperationError.
 *  c. deactivateActionDefinition, same cases as b.
 *  d. getActionsForHolderType returns [] for another tenant's type.
 *  e. getCompatibleFieldsForAction returns [] for another tenant's type.
 *  f. getActionLogs returns an empty page for another tenant's holder.
 *  g. Positive controls for a–f with the owner tenant.
 *
 * WARNING: creates and deletes real data, prefixed `__test_tenantad_`.
 */

import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { asc, eq, like } from "drizzle-orm";
import { db } from "@/lib/db";
import { tenants, actionDefinitions } from "@/lib/db/schema";
import { enablePresenceControl } from "@/lib/server/presence/provisioning";

import { createTenant } from "../tenants";
import { createHolderType } from "../holder-types";
import { createHolder } from "../holders";
import {
  createActionDefinition,
  updateActionDefinition,
  deactivateActionDefinition,
  getActionsForHolderType,
  getCompatibleFieldsForAction,
  getActionLogs,
  executeAction,
  logScanEntry,
} from "../actions";
import {
  NotFoundError,
  ValidationError,
  ForbiddenOperationError,
} from "../errors";
import type {
  Tenant,
  HolderTypeWithFields,
  HolderWithFields,
  FieldDefinition,
  ActionDefinitionWithField,
} from "../types";

// ─── Test fixtures ──────────────────────────────────────────────────────────

const TEST_PREFIX = "__test_tenantad_";

let tenantA: Tenant;
let tenantB: Tenant;
let typeA: HolderTypeWithFields;
let typeB: HolderTypeWithFields;
/** Tenant B's number field, the target of every non-system action of B. */
let saldoB: FieldDefinition;
/** Tenant B's action at position 0 (update and read cases). */
let actionB1: ActionDefinitionWithField;
/** Tenant B's action at position 1, reserved for the deactivate cases. */
let actionB2: ActionDefinitionWithField;
/** Tenant B's system presence toggle, provisioned by feature code. */
let systemActionIdB: string;
/** Tenant B's holder, with log rows written by B. */
let holderB: HolderWithFields;

/** Read every action of a holder type directly, active or not, bypassing the DAL under test. */
async function readActions(holderTypeId: string) {
  return db
    .select()
    .from(actionDefinitions)
    .where(eq(actionDefinitions.holderTypeId, holderTypeId))
    .orderBy(asc(actionDefinitions.createdAt), asc(actionDefinitions.id));
}

/** Read one action directly, bypassing the DAL under test. */
async function readAction(id: string) {
  const [row] = await db
    .select()
    .from(actionDefinitions)
    .where(eq(actionDefinitions.id, id));
  return row;
}

beforeAll(async () => {
  // Two isolated tenants.
  tenantA = await createTenant({ name: `${TEST_PREFIX}Tenant_A` });
  tenantB = await createTenant({ name: `${TEST_PREFIX}Tenant_B` });

  typeA = await createHolderType(tenantA.id, {
    name: `${TEST_PREFIX}HolderType_A`,
    fieldDefinitions: [
      { name: "puntos", label: "Puntos", fieldType: "number", position: 0 },
    ],
  });

  typeB = await createHolderType(tenantB.id, {
    name: `${TEST_PREFIX}HolderType_B`,
    fieldDefinitions: [
      { name: "saldo", label: "Saldo", fieldType: "number", position: 0 },
      { name: "nota", label: "Nota", fieldType: "text", position: 1 },
    ],
  });
  [saldoB] = typeB.fieldDefinitions;

  actionB1 = await createActionDefinition(typeB.id, tenantB.id, {
    name: "Consumir",
    actionType: "decrement",
    targetFieldDefinitionId: saldoB.id,
    config: { amount: 1 },
  });
  actionB2 = await createActionDefinition(typeB.id, tenantB.id, {
    name: "Recargar",
    actionType: "increment",
    targetFieldDefinitionId: saldoB.id,
    config: { amount: 5 },
  });

  // A real system action in tenant B, the way presence control creates one.
  const presence = await enablePresenceControl(tenantB.id, typeB.id);
  systemActionIdB = presence.actionDefinitionId;

  // Tenant B's holder with a scan row and an action row in its log.
  holderB = await createHolder(typeB.id, tenantB.id, `${TEST_PREFIX}B001`, {
    [saldoB.id]: 10,
  });
  await logScanEntry({ holderId: holderB.id, tenantId: tenantB.id });
  await executeAction({
    holderId: holderB.id,
    actionDefinitionId: actionB1.id,
    tenantId: tenantB.id,
  });
});

afterAll(async () => {
  // Cascade-delete both test tenants and all associated data.
  await db.delete(tenants).where(like(tenants.name, `${TEST_PREFIX}%`));
});

// ─── a. createActionDefinition ──────────────────────────────────────────────

describe("createActionDefinition", () => {
  it("refuses another tenant's holder type like an unknown one and leaves B's action list unchanged", async () => {
    const before = await readActions(typeB.id);

    // The unknown-id outcome this denial must match.
    await expect(
      createActionDefinition(randomUUID(), tenantA.id, {
        name: "Hijacked",
        actionType: "decrement",
        targetFieldDefinitionId: saldoB.id,
        isAutoExecute: true,
      }),
    ).rejects.toThrow(NotFoundError);

    // The worst case: an auto-action on B's type, targeting B's field.
    await expect(
      createActionDefinition(typeB.id, tenantA.id, {
        name: "Hijacked",
        actionType: "decrement",
        targetFieldDefinitionId: saldoB.id,
        config: { amount: 100 },
        isAutoExecute: true,
      }),
    ).rejects.toThrow(NotFoundError);

    expect(await readActions(typeB.id)).toEqual(before);
  });

  it("keeps the target-field check: A's own holder type with B's field is refused", async () => {
    const beforeA = await readActions(typeA.id);
    const beforeB = await readActions(typeB.id);

    await expect(
      createActionDefinition(typeA.id, tenantA.id, {
        name: "Hijacked",
        actionType: "decrement",
        targetFieldDefinitionId: saldoB.id,
      }),
    ).rejects.toThrow(ValidationError);

    expect(await readActions(typeA.id)).toEqual(beforeA);
    expect(await readActions(typeB.id)).toEqual(beforeB);
  });

  it("creates the action for the holder type's owner tenant", async () => {
    const created = await createActionDefinition(typeB.id, tenantB.id, {
      name: "Bonificar",
      actionType: "increment",
      targetFieldDefinitionId: saldoB.id,
      config: { amount: 2 },
    });
    expect(created.holderTypeId).toBe(typeB.id);
    expect(created.targetFieldName).toBe("saldo");
    expect((await readAction(created.id)).name).toBe("Bonificar");
  });
});

// ─── b. updateActionDefinition ──────────────────────────────────────────────

describe("updateActionDefinition", () => {
  it("refuses another tenant's action like an unknown id and leaves it unchanged", async () => {
    const before = await readAction(actionB1.id);

    await expect(
      updateActionDefinition(randomUUID(), tenantA.id, {
        name: "Hijacked",
        isAutoExecute: true,
      }),
    ).rejects.toThrow(NotFoundError);

    await expect(
      updateActionDefinition(actionB1.id, tenantA.id, {
        name: "Hijacked",
        config: { amount: 100 },
        isAutoExecute: true,
      }),
    ).rejects.toThrow(NotFoundError);

    const after = await readAction(actionB1.id);
    expect(after).toEqual(before);
    expect(after.name).toBe("Consumir");
    expect(after.isAutoExecute).toBe(false);
  });

  it("refuses another tenant's system action like an unknown id, not as a system row", async () => {
    const before = await readAction(systemActionIdB);

    // NotFoundError, not ForbiddenOperationError: the tenant check comes
    // first, so a foreign system row is not even confirmed to exist.
    await expect(
      updateActionDefinition(systemActionIdB, tenantA.id, {
        isAutoExecute: false,
        isActive: false,
      }),
    ).rejects.toThrow(NotFoundError);

    expect(await readAction(systemActionIdB)).toEqual(before);
  });

  it("refuses the owner tenant's own system action with ForbiddenOperationError", async () => {
    const before = await readAction(systemActionIdB);
    expect(before.isSystem).toBe(true);

    await expect(
      updateActionDefinition(systemActionIdB, tenantB.id, {
        isAutoExecute: false,
        isActive: false,
      }),
    ).rejects.toThrow(ForbiddenOperationError);

    expect(await readAction(systemActionIdB)).toEqual(before);
  });

  it("updates the action for its owner tenant", async () => {
    const updated = await updateActionDefinition(actionB1.id, tenantB.id, {
      name: "Consumir editado",
    });
    expect(updated.name).toBe("Consumir editado");
    expect(updated.targetFieldName).toBe("saldo");
    expect((await readAction(actionB1.id)).name).toBe("Consumir editado");
  });
});

// ─── c. deactivateActionDefinition ──────────────────────────────────────────

describe("deactivateActionDefinition", () => {
  it("refuses another tenant's action like an unknown id and leaves it active", async () => {
    const before = await readAction(actionB2.id);

    await expect(
      deactivateActionDefinition(randomUUID(), tenantA.id),
    ).rejects.toThrow(NotFoundError);

    await expect(
      deactivateActionDefinition(actionB2.id, tenantA.id),
    ).rejects.toThrow(NotFoundError);

    const after = await readAction(actionB2.id);
    expect(after).toEqual(before);
    expect(after.isActive).toBe(true);
  });

  it("cannot retire another tenant's system presence toggle", async () => {
    const before = await readAction(systemActionIdB);

    await expect(
      deactivateActionDefinition(systemActionIdB, tenantA.id),
    ).rejects.toThrow(NotFoundError);

    const after = await readAction(systemActionIdB);
    expect(after).toEqual(before);
    expect(after.isActive).toBe(true);
  });

  it("refuses the owner tenant's own system action with ForbiddenOperationError", async () => {
    const before = await readAction(systemActionIdB);

    await expect(
      deactivateActionDefinition(systemActionIdB, tenantB.id),
    ).rejects.toThrow(ForbiddenOperationError);

    const after = await readAction(systemActionIdB);
    expect(after).toEqual(before);
    expect(after.isActive).toBe(true);
  });

  it("deactivates the action for its owner tenant", async () => {
    await deactivateActionDefinition(actionB2.id, tenantB.id);
    expect((await readAction(actionB2.id)).isActive).toBe(false);
  });
});

// ─── d. getActionsForHolderType ───────────────────────────────────────────────

describe("getActionsForHolderType", () => {
  it("returns [] for another tenant's holder type, as for an unknown one", async () => {
    await expect(
      getActionsForHolderType(randomUUID(), tenantA.id),
    ).resolves.toEqual([]);

    await expect(
      getActionsForHolderType(typeB.id, tenantA.id),
    ).resolves.toEqual([]);
  });

  it("returns the holder type's active actions in order for its owner tenant", async () => {
    const actions = await getActionsForHolderType(typeB.id, tenantB.id);
    const expected = (await readActions(typeB.id))
      .filter((a) => a.isActive)
      .sort((x, y) => x.position - y.position)
      .map((a) => a.id);

    // `actionB2` is deactivated above; the active filter still applies. The
    // system toggle stays in: this read is unfiltered (constraint #27).
    expect(actions.map((a) => a.id)).toEqual(expected);
    expect(expected).toContain(actionB1.id);
    expect(expected).toContain(systemActionIdB);
    expect(expected).not.toContain(actionB2.id);
  });
});

// ─── e. getCompatibleFieldsForAction ────────────────────────────────────────

describe("getCompatibleFieldsForAction", () => {
  it("returns [] for another tenant's holder type, as for an unknown one", async () => {
    await expect(
      getCompatibleFieldsForAction(randomUUID(), tenantA.id, "increment"),
    ).resolves.toEqual([]);

    await expect(
      getCompatibleFieldsForAction(typeB.id, tenantA.id, "increment"),
    ).resolves.toEqual([]);
  });

  it("returns the holder type's compatible fields for its owner tenant", async () => {
    const fields = await getCompatibleFieldsForAction(
      typeB.id,
      tenantB.id,
      "increment",
    );
    expect(fields.map((f) => f.id)).toEqual([saldoB.id]);
  });
});

// ─── f. getActionLogs ───────────────────────────────────────────────────────

describe("getActionLogs", () => {
  it("returns an empty page for another tenant's holder, as for an unknown one", async () => {
    const unknown = await getActionLogs(randomUUID(), tenantA.id);
    expect(unknown).toEqual({ data: [], total: 0, limit: 50, offset: 0 });

    await expect(getActionLogs(holderB.id, tenantA.id)).resolves.toEqual(unknown);
  });

  it("returns the holder's log for its owner tenant", async () => {
    const page = await getActionLogs(holderB.id, tenantB.id);

    expect(page.total).toBe(2);
    expect(page.data).toHaveLength(2);
    expect(page.data.every((log) => log.tenantId === tenantB.id)).toBe(true);
    expect(page.data.map((log) => log.logType).sort()).toEqual([
      "action",
      "scan",
    ]);
  });
});
