/**
 * Integration tests for tenant isolation in `executeAction`.
 *
 * `executeAction` is the write primitive every operational scan, override
 * resume, manual action and external execute call goes through. Its callers
 * resolve the card within the tenant, but the action definition id is
 * client-supplied (`executeActionAction`, `resumeAutoActionsAction`'s
 * `pendingActionIds`, the external route). Without the card-type predicate a
 * tenant could run another tenant's definition on its own card, writing a
 * `field_values` row keyed by the other tenant's field and logging the other
 * tenant's action. Without the card's tenant check, a foreign card id would get
 * its field value written before the first tenant-checked step fails.
 * These tests are the evidence that both checks are there.
 *
 * Every denial must match the unknown-id outcome (NotFoundError naming the same
 * entity) and leave the database exactly as it was: no field value, no log row,
 * no snapshot, on either tenant.
 *
 * Covered:
 *  a. Tenant A runs B's action definition on A's own card → not found.
 *  b. Tenant A runs its own definition with B's card id → not found.
 *  c. A definition of another card type of the same tenant on A's card → not found.
 *  d. Positive control: A's definition on A's card succeeds and logs one row.
 *
 * WARNING: creates and deletes real data, prefixed `__test_tenantexec_`.
 */

import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { asc, eq, inArray, like } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  tenants,
  cards,
  fieldValues,
  actionLogs,
  cardSnapshots,
} from "@/lib/db/schema";

import { createTenant } from "../tenants";
import { createCardType } from "../card-types";
import { createCard } from "../cards";
import { createActionDefinition, executeAction } from "../actions";
import { NotFoundError } from "../errors";
import type {
  Tenant,
  CardTypeWithFields,
  CardWithFields,
  FieldDefinition,
  ActionDefinitionWithField,
} from "../types";

// ─── Test fixtures ──────────────────────────────────────────────────────────

const TEST_PREFIX = "__test_tenantexec_";

let tenantA: Tenant;
let tenantB: Tenant;
/** Tenant A's card type holding cardA. */
let typeA1: CardTypeWithFields;
/** A second card type of tenant A, with its own field and action. */
let typeA2: CardTypeWithFields;
let typeB: CardTypeWithFields;
/** Number field of typeA1, the target of actionA1. */
let puntosA1: FieldDefinition;
/** Number field of typeA2, the target of actionA2. */
let creditosA2: FieldDefinition;
/** Number field of typeB, the target of actionB. */
let saldoB: FieldDefinition;
let actionA1: ActionDefinitionWithField;
let actionA2: ActionDefinitionWithField;
let actionB: ActionDefinitionWithField;
/** Tenant A's card, of typeA1. */
let cardA: CardWithFields;
/** Tenant B's card, of typeB. */
let cardB: CardWithFields;

/**
 * Everything `executeAction` writes, for both cards, read directly and bypassing
 * the DAL under test: field values, log rows, snapshots and the snapshot
 * pointer on the card itself.
 */
async function readWrites() {
  const cardIds = [cardA.id, cardB.id];
  return {
    fieldValues: await db
      .select()
      .from(fieldValues)
      .where(inArray(fieldValues.cardId, cardIds))
      .orderBy(asc(fieldValues.cardId), asc(fieldValues.fieldDefinitionId)),
    actionLogs: await db
      .select()
      .from(actionLogs)
      .where(inArray(actionLogs.tenantId, [tenantA.id, tenantB.id]))
      .orderBy(asc(actionLogs.id)),
    cardSnapshots: await db
      .select()
      .from(cardSnapshots)
      .where(inArray(cardSnapshots.cardId, cardIds))
      .orderBy(asc(cardSnapshots.id)),
    cards: await db
      .select()
      .from(cards)
      .where(inArray(cards.id, cardIds))
      .orderBy(asc(cards.id)),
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

  typeA1 = await createCardType(tenantA.id, {
    name: `${TEST_PREFIX}CardType_A1`,
    fieldDefinitions: [
      { name: "puntos", label: "Puntos", fieldType: "number", position: 0 },
    ],
  });
  typeA2 = await createCardType(tenantA.id, {
    name: `${TEST_PREFIX}CardType_A2`,
    fieldDefinitions: [
      { name: "creditos", label: "Créditos", fieldType: "number", position: 0 },
    ],
  });
  typeB = await createCardType(tenantB.id, {
    name: `${TEST_PREFIX}CardType_B`,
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

  cardA = await createCard(typeA1.id, tenantA.id, `${TEST_PREFIX}A001`, {
    [puntosA1.id]: 5,
  });
  cardB = await createCard(typeB.id, tenantB.id, `${TEST_PREFIX}B001`, {
    [saldoB.id]: 10,
  });
});

afterAll(async () => {
  // Cascade-delete both test tenants and all associated data.
  await db.delete(tenants).where(like(tenants.name, `${TEST_PREFIX}%`));
});

// ─── a. Another tenant's definition ─────────────────────────────────────────

describe("executeAction with another tenant's action definition", () => {
  it("refuses B's definition on A's own card like an unknown one and writes nothing", async () => {
    const before = await readWrites();

    // The unknown-id outcome this denial must match.
    const unknownId = randomUUID();
    await expectNotFound(
      executeAction({
        cardId: cardA.id,
        actionDefinitionId: unknownId,
        tenantId: tenantA.id,
      }),
      "ActionDefinition",
      unknownId,
    );

    await expectNotFound(
      executeAction({
        cardId: cardA.id,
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
        (fv) => fv.cardId === cardA.id && fv.fieldDefinitionId === saldoB.id,
      ),
    ).toEqual([]);
  });
});

// ─── b. Another tenant's card ───────────────────────────────────────────────

describe("executeAction with another tenant's card", () => {
  it("refuses B's card id like an unknown one and leaves B's card untouched", async () => {
    const before = await readWrites();

    // The unknown-id outcome this denial must match.
    const unknownId = randomUUID();
    await expectNotFound(
      executeAction({
        cardId: unknownId,
        actionDefinitionId: actionA1.id,
        tenantId: tenantA.id,
      }),
      "Card",
      unknownId,
    );

    await expectNotFound(
      executeAction({
        cardId: cardB.id,
        actionDefinitionId: actionA1.id,
        tenantId: tenantA.id,
      }),
      "Card",
      cardB.id,
    );

    const after = await readWrites();
    expect(after).toEqual(before);
    // B's own value, and no value keyed by A's field on B's card.
    expect(
      after.fieldValues.find(
        (fv) => fv.cardId === cardB.id && fv.fieldDefinitionId === saldoB.id,
      )?.valueNumber,
    ).toBe(10);
    expect(
      after.fieldValues.filter(
        (fv) => fv.cardId === cardB.id && fv.fieldDefinitionId === puntosA1.id,
      ),
    ).toEqual([]);
  });
});

// ─── c. Another card type of the same tenant ────────────────────────────────

describe("executeAction with a definition of another card type", () => {
  it("refuses typeA2's definition on a typeA1 card like an unknown one and writes nothing", async () => {
    const before = await readWrites();

    await expectNotFound(
      executeAction({
        cardId: cardA.id,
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
        (fv) => fv.cardId === cardA.id && fv.fieldDefinitionId === creditosA2.id,
      ),
    ).toEqual([]);
  });
});

// ─── d. Positive control ────────────────────────────────────────────────────

describe("executeAction within the tenant and card type", () => {
  it("runs A's definition on A's card and logs exactly one row", async () => {
    const before = await readWrites();

    const result = await executeAction({
      cardId: cardA.id,
      actionDefinitionId: actionA1.id,
      tenantId: tenantA.id,
    });

    expect(result.previousValue).toBe(5);
    expect(result.newValue).toBe(6);

    const after = await readWrites();
    const [value] = after.fieldValues.filter(
      (fv) => fv.cardId === cardA.id && fv.fieldDefinitionId === puntosA1.id,
    );
    expect(value.valueNumber).toBe(6);

    const newLogs = after.actionLogs.filter(
      (row) => !before.actionLogs.some((b) => b.id === row.id),
    );
    expect(newLogs).toHaveLength(1);
    expect(newLogs[0]).toMatchObject({
      id: result.log.id,
      tenantId: tenantA.id,
      cardId: cardA.id,
      actionDefinitionId: actionA1.id,
      logType: "action",
    });

    // B's card is untouched by A's execution.
    expect(after.fieldValues.filter((fv) => fv.cardId === cardB.id)).toEqual(
      before.fieldValues.filter((fv) => fv.cardId === cardB.id),
    );
  });
});
