/**
 * Integration tests for tenant isolation on the feed summary-field configuration.
 *
 * `card_type_summary_fields` carries its own `tenant_id`, but the card type id
 * it is written and read by comes from the client. Before W-28 the replace
 * deleted by `card_type_id` alone, so a master of tenant A holding one of
 * tenant B's card type UUIDs could erase B's feed configuration (an empty list)
 * or overwrite it with rows of A's own (B's field ids). Nothing failed. These
 * tests are the evidence that the tenant is checked.
 *
 * For each function: a denial case (tenant A passes one of B's ids → the same
 * outcome as an unknown id, and B's rows read back unchanged) and a positive
 * control (the owner tenant succeeds).
 *
 * Covered:
 *  a. setCardTypeSummaryFields refuses another tenant's card type, both the
 *     erase (empty list) and the overwrite (B's own field ids), and writes or
 *     deletes nothing.
 *  b. setCardTypeSummaryFields keeps the field check: A's own card type with
 *     B's field is refused.
 *  c. setCardTypeSummaryFields deletes only the caller tenant's rows of the
 *     card type.
 *  d. getSummaryFieldsForCardType returns [] for another tenant's card type.
 *  e. Positive controls for a and d with the owner tenant.
 *
 * WARNING: creates and deletes real data, prefixed `__test_tenantsum_`.
 */

import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { asc, eq, like } from "drizzle-orm";
import { db } from "@/lib/db";
import { tenants, cardTypeSummaryFields } from "@/lib/db/schema";

import { createTenant } from "../tenants";
import { createCardType } from "../card-types";
import {
  setCardTypeSummaryFields,
  getSummaryFieldsForCardType,
} from "../dashboard-settings";
import { NotFoundError } from "../errors";
import type { Tenant, CardTypeWithFields, FieldDefinition } from "../types";

// ─── Test fixtures ──────────────────────────────────────────────────────────

const TEST_PREFIX = "__test_tenantsum_";

let tenantA: Tenant;
let tenantB: Tenant;
let typeA: CardTypeWithFields;
let typeB: CardTypeWithFields;
let fieldA: FieldDefinition;
/** Tenant B's two text fields; B's feed shows both. */
let fieldB1: FieldDefinition;
let fieldB2: FieldDefinition;
/** Tenant B's third field, never in B's feed; the stray row of case c. */
let fieldB3: FieldDefinition;

/**
 * Read every summary row of a card type directly, whatever its `tenant_id`,
 * bypassing the DAL under test.
 */
async function readSummaryRows(cardTypeId: string) {
  return db
    .select()
    .from(cardTypeSummaryFields)
    .where(eq(cardTypeSummaryFields.cardTypeId, cardTypeId))
    .orderBy(asc(cardTypeSummaryFields.position), asc(cardTypeSummaryFields.id));
}

beforeAll(async () => {
  // Two isolated tenants.
  tenantA = await createTenant({ name: `${TEST_PREFIX}Tenant_A` });
  tenantB = await createTenant({ name: `${TEST_PREFIX}Tenant_B` });

  typeA = await createCardType(tenantA.id, {
    name: `${TEST_PREFIX}CardType_A`,
    fieldDefinitions: [
      { name: "nombre", label: "Nombre", fieldType: "text", position: 0 },
    ],
  });
  [fieldA] = typeA.fieldDefinitions;

  typeB = await createCardType(tenantB.id, {
    name: `${TEST_PREFIX}CardType_B`,
    fieldDefinitions: [
      { name: "matricula", label: "Matrícula", fieldType: "text", position: 0 },
      { name: "alias", label: "Alias", fieldType: "text", position: 1 },
      { name: "color", label: "Color", fieldType: "text", position: 2 },
    ],
  });
  [fieldB1, fieldB2, fieldB3] = typeB.fieldDefinitions;

  await setCardTypeSummaryFields(typeB.id, tenantB.id, {
    fieldDefinitionIds: [fieldB1.id, fieldB2.id],
  });
});

afterAll(async () => {
  // Cascade-delete both test tenants and all associated data.
  await db.delete(tenants).where(like(tenants.name, `${TEST_PREFIX}%`));
});

// ─── a–c. setCardTypeSummaryFields ──────────────────────────────────────────

describe("setCardTypeSummaryFields", () => {
  it("refuses another tenant's card type like an unknown one and leaves B's rows unchanged", async () => {
    const before = await readSummaryRows(typeB.id);
    expect(before).toHaveLength(2);

    // The unknown-id outcome this denial must match.
    await expect(
      setCardTypeSummaryFields(randomUUID(), tenantA.id, {
        fieldDefinitionIds: [],
      }),
    ).rejects.toThrow(NotFoundError);

    // The erase: an empty list used to delete every row of B's card type.
    await expect(
      setCardTypeSummaryFields(typeB.id, tenantA.id, {
        fieldDefinitionIds: [],
      }),
    ).rejects.toThrow(NotFoundError);

    // The overwrite: B's own field ids used to pass the field check and be
    // re-inserted under A's tenant id.
    await expect(
      setCardTypeSummaryFields(typeB.id, tenantA.id, {
        fieldDefinitionIds: [fieldB2.id],
      }),
    ).rejects.toThrow(NotFoundError);

    expect(await readSummaryRows(typeB.id)).toEqual(before);
  });

  it("keeps the field check: A's own card type with B's field is refused", async () => {
    const beforeA = await readSummaryRows(typeA.id);
    const beforeB = await readSummaryRows(typeB.id);

    await expect(
      setCardTypeSummaryFields(typeA.id, tenantA.id, {
        fieldDefinitionIds: [fieldB1.id],
      }),
    ).rejects.toThrow(/does not belong to card type/);

    expect(await readSummaryRows(typeA.id)).toEqual(beforeA);
    expect(await readSummaryRows(typeB.id)).toEqual(beforeB);
  });

  it("deletes only the caller tenant's rows of the card type", async () => {
    // A row under B's card type carrying A's tenant id: what the unscoped
    // replace could write before W-28. Inserted directly; the DAL now refuses it.
    const [stray] = await db
      .insert(cardTypeSummaryFields)
      .values({
        tenantId: tenantA.id,
        cardTypeId: typeB.id,
        fieldDefinitionId: fieldB3.id,
        position: 9,
      })
      .returning();

    try {
      const rows = await setCardTypeSummaryFields(typeB.id, tenantB.id, {
        fieldDefinitionIds: [fieldB1.id],
      });
      expect(rows.map((r) => r.fieldDefinitionId)).toEqual([fieldB1.id]);

      const after = await readSummaryRows(typeB.id);
      expect(after.map((r) => [r.tenantId, r.fieldDefinitionId])).toEqual([
        [tenantB.id, fieldB1.id],
        [tenantA.id, fieldB3.id],
      ]);
    } finally {
      await db
        .delete(cardTypeSummaryFields)
        .where(eq(cardTypeSummaryFields.id, stray.id));
    }
  });

  it("replaces the configuration for the card type's owner tenant", async () => {
    const rows = await setCardTypeSummaryFields(typeB.id, tenantB.id, {
      fieldDefinitionIds: [fieldB2.id, fieldB1.id],
    });
    expect(rows.map((r) => [r.tenantId, r.fieldDefinitionId, r.position])).toEqual([
      [tenantB.id, fieldB2.id, 0],
      [tenantB.id, fieldB1.id, 1],
    ]);

    const after = await readSummaryRows(typeB.id);
    expect(after.map((r) => [r.tenantId, r.fieldDefinitionId])).toEqual([
      [tenantB.id, fieldB2.id],
      [tenantB.id, fieldB1.id],
    ]);

    // Tenant A configures its own card type the same way.
    const own = await setCardTypeSummaryFields(typeA.id, tenantA.id, {
      fieldDefinitionIds: [fieldA.id],
    });
    expect(own.map((r) => [r.tenantId, r.cardTypeId, r.fieldDefinitionId])).toEqual([
      [tenantA.id, typeA.id, fieldA.id],
    ]);
  });
});

// ─── d. getSummaryFieldsForCardType ─────────────────────────────────────────

describe("getSummaryFieldsForCardType", () => {
  it("returns [] for another tenant's card type, like an unknown one", async () => {
    // The unknown-id outcome this denial must match.
    expect(await getSummaryFieldsForCardType(randomUUID(), tenantA.id)).toEqual([]);

    expect(await readSummaryRows(typeB.id)).not.toHaveLength(0);
    expect(await getSummaryFieldsForCardType(typeB.id, tenantA.id)).toEqual([]);
  });

  it("returns the owner tenant's rows ordered by position", async () => {
    const rows = await getSummaryFieldsForCardType(typeB.id, tenantB.id);
    expect(rows).toEqual(await readSummaryRows(typeB.id));
    expect(rows.map((r) => r.position)).toEqual([0, 1]);
  });
});
