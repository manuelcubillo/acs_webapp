/**
 * Integration tests for tenant isolation in `executeAction`.
 *
 * `executeAction` is the write primitive every operational scan, override
 * resume, manual action and external execute call goes through. Its callers
 * resolve the holder within the tenant, but the action definition id is
 * client-supplied (`executeActionAction`, `resumeAutoActionsAction`'s
 * `pendingActionIds`, the external route). Without the holder-type predicate a
 * tenant could run another tenant's definition on its own holder, writing a
 * `field_values` row keyed by the other tenant's field and logging the other
 * tenant's action. Without the holder's tenant check, a foreign holder id would get
 * its field value written before the first tenant-checked step fails.
 * These tests are the evidence that both checks are there.
 *
 * Every denial must match the unknown-id outcome (NotFoundError naming the same
 * entity) and leave the database exactly as it was: no field value, no log row,
 * no snapshot, on either tenant.
 *
 * Covered:
 *  a. Tenant A runs B's action definition on A's own holder → not found.
 *  b. Tenant A runs its own definition with B's holder id → not found.
 *  c. A definition of another holder type of the same tenant on A's holder → not found.
 *  d. Positive control: A's definition on A's holder succeeds and logs one row.
 *
 * WARNING: creates and deletes real data, prefixed `__test_tenantexec_`.
 */

import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { asc, inArray, like } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  tenants,
  holders,
  fieldValues,
  actionLogs,
  holderSnapshots,
} from "@/lib/db/schema";

import { createTenant } from "../tenants";
import { createHolderType } from "../holder-types";
import { createHolder } from "../holders";
import { createActionDefinition, executeAction } from "../actions";
import { NotFoundError } from "../errors";
import type {
  Tenant,
  HolderTypeWithFields,
  HolderWithFields,
  FieldDefinition,
  ActionDefinitionWithField,
} from "../types";

// ─── Test fixtures ──────────────────────────────────────────────────────────

const TEST_PREFIX = "__test_tenantexec_";

let tenantA: Tenant;
let tenantB: Tenant;
/** Tenant A's holder type holding holderA. */
let typeA1: HolderTypeWithFields;
/** A second holder type of tenant A, with its own field and action. */
let typeA2: HolderTypeWithFields;
let typeB: HolderTypeWithFields;
/** Number field of typeA1, the target of actionA1. */
let puntosA1: FieldDefinition;
/** Number field of typeA2, the target of actionA2. */
let creditosA2: FieldDefinition;
/** Number field of typeB, the target of actionB. */
let saldoB: FieldDefinition;
let actionA1: ActionDefinitionWithField;
let actionA2: ActionDefinitionWithField;
let actionB: ActionDefinitionWithField;
/** Tenant A's holder, of typeA1. */
let holderA: HolderWithFields;
/** Tenant B's holder, of typeB. */
let holderB: HolderWithFields;

/**
 * Everything `executeAction` writes, for both holders, read directly and bypassing
 * the DAL under test: field values, log rows, snapshots and the snapshot
 * pointer on the holder itself.
 */
async function readWrites() {
  const holderIds = [holderA.id, holderB.id];
  return {
    fieldValues: await db
      .select()
      .from(fieldValues)
      .where(inArray(fieldValues.holderId, holderIds))
      .orderBy(asc(fieldValues.holderId), asc(fieldValues.fieldDefinitionId)),
    actionLogs: await db
      .select()
      .from(actionLogs)
      .where(inArray(actionLogs.tenantId, [tenantA.id, tenantB.id]))
      .orderBy(asc(actionLogs.id)),
    holderSnapshots: await db
      .select()
      .from(holderSnapshots)
      .where(inArray(holderSnapshots.holderId, holderIds))
      .orderBy(asc(holderSnapshots.id)),
    holders: await db
      .select()
      .from(holders)
      .where(inArray(holders.id, holderIds))
      .orderBy(asc(holders.id)),
  };
}

/**
 * Assert the not-found outcome exactly: the error class and the entity and id
 * it names, which is what an unknown id produces.
 */
async function expectNotFound(
  run: Promise<unknown>,
  entity: string,
  id: string,
): Promise<void> {
  const error = await run.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(NotFoundError);
  expect((error as NotFoundError).message).toBe(
    new NotFoundError(entity, id).message,
  );
}

beforeAll(async () => {
  // Two isolated tenants.
  tenantA = await createTenant({ name: `${TEST_PREFIX}Tenant_A` });
  tenantB = await createTenant({ name: `${TEST_PREFIX}Tenant_B` });

  typeA1 = await createHolderType(tenantA.id, {
    name: `${TEST_PREFIX}HolderType_A1`,
    fieldDefinitions: [
      { name: "puntos", label: "Puntos", fieldType: "number", position: 0 },
    ],
  });
  typeA2 = await createHolderType(tenantA.id, {
    name: `${TEST_PREFIX}HolderType_A2`,
    fieldDefinitions: [
      { name: "creditos", label: "Créditos", fieldType: "number", position: 0 },
    ],
  });
  typeB = await createHolderType(tenantB.id, {
    name: `${TEST_PREFIX}HolderType_B`,
    fieldDefinitions: [
      { name: "saldo", label: "Saldo", fieldType: "number", position: 0 },
    ],
  });
  [puntosA1] = typeA1.fieldDefinitions;
  [creditosA2] = typeA2.fieldDefinitions;
  [saldoB] = typeB.fieldDefinitions;

  actionA1 = await createActionDefinition(typeA1.id, tenantA.id, {
    name: "Sumar punto",
    actionType: "increment",
    targetFieldDefinitionId: puntosA1.id,
    config: { amount: 1 },
  });
  actionA2 = await createActionDefinition(typeA2.id, tenantA.id, {
    name: "Sumar crédito",
    actionType: "increment",
    targetFieldDefinitionId: creditosA2.id,
    config: { amount: 1 },
  });
  actionB = await createActionDefinition(typeB.id, tenantB.id, {
    name: "Consumir",
    actionType: "decrement",
    targetFieldDefinitionId: saldoB.id,
    config: { amount: 1 },
  });

  holderA = await createHolder(typeA1.id, tenantA.id, `${TEST_PREFIX}A001`, {
    [puntosA1.id]: 5,
  });
  holderB = await createHolder(typeB.id, tenantB.id, `${TEST_PREFIX}B001`, {
    [saldoB.id]: 10,
  });
});

afterAll(async () => {
  // Cascade-delete both test tenants and all associated data.
  await db.delete(tenants).where(like(tenants.name, `${TEST_PREFIX}%`));
});

// ─── a. Another tenant's definition ─────────────────────────────────────────

describe("executeAction with another tenant's action definition", () => {
  it("refuses B's definition on A's own holder like an unknown one and writes nothing", async () => {
    const before = await readWrites();

    // The unknown-id outcome this denial must match.
    const unknownId = randomUUID();
    await expectNotFound(
      executeAction({
        holderId: holderA.id,
        actionDefinitionId: unknownId,
        tenantId: tenantA.id,
      }),
      "ActionDefinition",
      unknownId,
    );

    await expectNotFound(
      executeAction({
        holderId: holderA.id,
        actionDefinitionId: actionB.id,
        tenantId: tenantA.id,
      }),
      "ActionDefinition",
      actionB.id,
    );

    const after = await readWrites();
    expect(after).toEqual(before);
    // Named explicitly: the write this fix closes is a value keyed by B's field.
    expect(
      after.fieldValues.filter(
        (fv) => fv.holderId === holderA.id && fv.fieldDefinitionId === saldoB.id,
      ),
    ).toEqual([]);
  });
});

// ─── b. Another tenant's holder ───────────────────────────────────────────────

describe("executeAction with another tenant's holder", () => {
  it("refuses B's holder id like an unknown one and leaves B's holder untouched", async () => {
    const before = await readWrites();

    // The unknown-id outcome this denial must match.
    const unknownId = randomUUID();
    await expectNotFound(
      executeAction({
        holderId: unknownId,
        actionDefinitionId: actionA1.id,
        tenantId: tenantA.id,
      }),
      "Holder",
      unknownId,
    );

    await expectNotFound(
      executeAction({
        holderId: holderB.id,
        actionDefinitionId: actionA1.id,
        tenantId: tenantA.id,
      }),
      "Holder",
      holderB.id,
    );

    const after = await readWrites();
    expect(after).toEqual(before);
    // B's own value, and no value keyed by A's field on B's holder.
    expect(
      after.fieldValues.find(
        (fv) => fv.holderId === holderB.id && fv.fieldDefinitionId === saldoB.id,
      )?.valueNumber,
    ).toBe(10);
    expect(
      after.fieldValues.filter(
        (fv) => fv.holderId === holderB.id && fv.fieldDefinitionId === puntosA1.id,
      ),
    ).toEqual([]);
  });
});

// ─── c. Another holder type of the same tenant ────────────────────────────────

describe("executeAction with a definition of another holder type", () => {
  it("refuses typeA2's definition on a typeA1 holder like an unknown one and writes nothing", async () => {
    const before = await readWrites();

    await expectNotFound(
      executeAction({
        holderId: holderA.id,
        actionDefinitionId: actionA2.id,
        tenantId: tenantA.id,
      }),
      "ActionDefinition",
      actionA2.id,
    );

    const after = await readWrites();
    expect(after).toEqual(before);
    expect(
      after.fieldValues.filter(
        (fv) => fv.holderId === holderA.id && fv.fieldDefinitionId === creditosA2.id,
      ),
    ).toEqual([]);
  });
});

// ─── d. Positive control ────────────────────────────────────────────────────

describe("executeAction within the tenant and holder type", () => {
  it("runs A's definition on A's holder and logs exactly one row", async () => {
    const before = await readWrites();

    const result = await executeAction({
      holderId: holderA.id,
      actionDefinitionId: actionA1.id,
      tenantId: tenantA.id,
    });

    expect(result.previousValue).toBe(5);
    expect(result.newValue).toBe(6);

    const after = await readWrites();
    const [value] = after.fieldValues.filter(
      (fv) => fv.holderId === holderA.id && fv.fieldDefinitionId === puntosA1.id,
    );
    expect(value.valueNumber).toBe(6);

    const newLogs = after.actionLogs.filter(
      (row) => !before.actionLogs.some((b) => b.id === row.id),
    );
    expect(newLogs).toHaveLength(1);
    expect(newLogs[0]).toMatchObject({
      id: result.log.id,
      tenantId: tenantA.id,
      holderId: holderA.id,
      actionDefinitionId: actionA1.id,
      logType: "action",
    });

    // B's holder is untouched by A's execution.
    expect(after.fieldValues.filter((fv) => fv.holderId === holderB.id)).toEqual(
      before.fieldValues.filter((fv) => fv.holderId === holderB.id),
    );
  });
});
