/**
 * Integration tests for tenant isolation on the feed summary-field configuration.
 *
 * `holder_type_summary_fields` carries its own `tenant_id`, but the holder type id
 * it is written and read by comes from the client. Before W-28 the replace
 * deleted by `holder_type_id` alone, so a master of tenant A holding one of
 * tenant B's holder type UUIDs could erase B's feed configuration (an empty list)
 * or overwrite it with rows of A's own (B's field ids). Nothing failed. These
 * tests are the evidence that the tenant is checked.
 *
 * For each function: a denial case (tenant A passes one of B's ids → the same
 * outcome as an unknown id, and B's rows read back unchanged) and a positive
 * control (the owner tenant succeeds).
 *
 * Covered:
 *  a. setHolderTypeSummaryFields refuses another tenant's holder type, both the
 *     erase (empty list) and the overwrite (B's own field ids), and writes or
 *     deletes nothing.
 *  b. setHolderTypeSummaryFields keeps the field check: A's own holder type with
 *     B's field is refused.
 *  c. setHolderTypeSummaryFields deletes only the caller tenant's rows of the
 *     holder type.
 *  d. getSummaryFieldsForHolderType returns [] for another tenant's holder type.
 *  e. Positive controls for a and d with the owner tenant.
 *
 * WARNING: creates and deletes real data, prefixed `__test_tenantsum_`.
 */

import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { asc, eq, like } from "drizzle-orm";
import { db } from "@/lib/db";
import { tenants, holderTypeSummaryFields } from "@/lib/db/schema";

import { createTenant } from "../tenants";
import { createHolderType } from "../holder-types";
import {
  setHolderTypeSummaryFields,
  getSummaryFieldsForHolderType,
} from "../dashboard-settings";
import { NotFoundError } from "../errors";
import type { Tenant, HolderTypeWithFields, FieldDefinition } from "../types";

// ─── Test fixtures ──────────────────────────────────────────────────────────

const TEST_PREFIX = "__test_tenantsum_";

let tenantA: Tenant;
let tenantB: Tenant;
let typeA: HolderTypeWithFields;
let typeB: HolderTypeWithFields;
let fieldA: FieldDefinition;
/** Tenant B's two text fields; B's feed shows both. */
let fieldB1: FieldDefinition;
let fieldB2: FieldDefinition;
/** Tenant B's third field, never in B's feed; the stray row of case c. */
let fieldB3: FieldDefinition;

/**
 * Read every summary row of a holder type directly, whatever its `tenant_id`,
 * bypassing the DAL under test.
 */
async function readSummaryRows(holderTypeId: string) {
  return db
    .select()
    .from(holderTypeSummaryFields)
    .where(eq(holderTypeSummaryFields.holderTypeId, holderTypeId))
    .orderBy(asc(holderTypeSummaryFields.position), asc(holderTypeSummaryFields.id));
}

beforeAll(async () => {
  // Two isolated tenants.
  tenantA = await createTenant({ name: `${TEST_PREFIX}Tenant_A` });
  tenantB = await createTenant({ name: `${TEST_PREFIX}Tenant_B` });

  typeA = await createHolderType(tenantA.id, {
    name: `${TEST_PREFIX}HolderType_A`,
    fieldDefinitions: [
      { name: "nombre", label: "Nombre", fieldType: "text", position: 0 },
    ],
  });
  [fieldA] = typeA.fieldDefinitions;

  typeB = await createHolderType(tenantB.id, {
    name: `${TEST_PREFIX}HolderType_B`,
    fieldDefinitions: [
      { name: "matricula", label: "Matrícula", fieldType: "text", position: 0 },
      { name: "alias", label: "Alias", fieldType: "text", position: 1 },
      { name: "color", label: "Color", fieldType: "text", position: 2 },
    ],
  });
  [fieldB1, fieldB2, fieldB3] = typeB.fieldDefinitions;

  await setHolderTypeSummaryFields(typeB.id, tenantB.id, {
    fieldDefinitionIds: [fieldB1.id, fieldB2.id],
  });
});

afterAll(async () => {
  // Cascade-delete both test tenants and all associated data.
  await db.delete(tenants).where(like(tenants.name, `${TEST_PREFIX}%`));
});

// ─── a–c. setHolderTypeSummaryFields ──────────────────────────────────────────

describe("setHolderTypeSummaryFields", () => {
  it("refuses another tenant's holder type like an unknown one and leaves B's rows unchanged", async () => {
    const before = await readSummaryRows(typeB.id);
    expect(before).toHaveLength(2);

    // The unknown-id outcome this denial must match.
    await expect(
      setHolderTypeSummaryFields(randomUUID(), tenantA.id, {
        fieldDefinitionIds: [],
      }),
    ).rejects.toThrow(NotFoundError);

    // The erase: an empty list used to delete every row of B's holder type.
    await expect(
      setHolderTypeSummaryFields(typeB.id, tenantA.id, {
        fieldDefinitionIds: [],
      }),
    ).rejects.toThrow(NotFoundError);

    // The overwrite: B's own field ids used to pass the field check and be
    // re-inserted under A's tenant id.
    await expect(
      setHolderTypeSummaryFields(typeB.id, tenantA.id, {
        fieldDefinitionIds: [fieldB2.id],
      }),
    ).rejects.toThrow(NotFoundError);

    expect(await readSummaryRows(typeB.id)).toEqual(before);
  });

  it("keeps the field check: A's own holder type with B's field is refused", async () => {
    const beforeA = await readSummaryRows(typeA.id);
    const beforeB = await readSummaryRows(typeB.id);

    await expect(
      setHolderTypeSummaryFields(typeA.id, tenantA.id, {
        fieldDefinitionIds: [fieldB1.id],
      }),
    ).rejects.toThrow(/does not belong to holder type/);

    expect(await readSummaryRows(typeA.id)).toEqual(beforeA);
    expect(await readSummaryRows(typeB.id)).toEqual(beforeB);
  });

  it("deletes only the caller tenant's rows of the holder type", async () => {
    // A row under B's holder type carrying A's tenant id: what the unscoped
    // replace could write before W-28. Inserted directly; the DAL now refuses it.
    const [stray] = await db
      .insert(holderTypeSummaryFields)
      .values({
        tenantId: tenantA.id,
        holderTypeId: typeB.id,
        fieldDefinitionId: fieldB3.id,
        position: 9,
      })
      .returning();

    try {
      const rows = await setHolderTypeSummaryFields(typeB.id, tenantB.id, {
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
        .delete(holderTypeSummaryFields)
        .where(eq(holderTypeSummaryFields.id, stray.id));
    }
  });

  it("replaces the configuration for the holder type's owner tenant", async () => {
    const rows = await setHolderTypeSummaryFields(typeB.id, tenantB.id, {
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

    // Tenant A configures its own holder type the same way.
    const own = await setHolderTypeSummaryFields(typeA.id, tenantA.id, {
      fieldDefinitionIds: [fieldA.id],
    });
    expect(own.map((r) => [r.tenantId, r.holderTypeId, r.fieldDefinitionId])).toEqual([
      [tenantA.id, typeA.id, fieldA.id],
    ]);
  });
});

// ─── d. getSummaryFieldsForHolderType ─────────────────────────────────────────

describe("getSummaryFieldsForHolderType", () => {
  it("returns [] for another tenant's holder type, like an unknown one", async () => {
    // The unknown-id outcome this denial must match.
    expect(await getSummaryFieldsForHolderType(randomUUID(), tenantA.id)).toEqual([]);

    expect(await readSummaryRows(typeB.id)).not.toHaveLength(0);
    expect(await getSummaryFieldsForHolderType(typeB.id, tenantA.id)).toEqual([]);
  });

  it("returns the owner tenant's rows ordered by position", async () => {
    const rows = await getSummaryFieldsForHolderType(typeB.id, tenantB.id);
    expect(rows).toEqual(await readSummaryRows(typeB.id));
    expect(rows.map((r) => r.position)).toEqual([0, 1]);
  });
});
