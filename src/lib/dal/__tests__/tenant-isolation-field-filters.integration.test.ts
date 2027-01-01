/**
 * Integration tests for tenant isolation on the two field-filter reads.
 *
 * `getCommonFieldDefinitions` and `getFilterableFieldDefinitions` return field
 * names, labels and validation rules (select options included) for whatever
 * holder-type UUIDs the caller hands them. They reach their tenant only through
 * `holder_type_id → holder_types.tenant_id`, so without that join one leaked holder
 * type UUID of tenant B exposes B's whole field configuration — and every
 * child UUID under it — to an operator of tenant A. Nothing fails when the
 * join is missing, so these tests are the evidence that it is there.
 *
 * For each function: a denial case (tenant A passes one of B's ids → the same
 * outcome as an unknown id, and B's rows read back unchanged) and a positive
 * control (the owner tenant succeeds).
 *
 * Covered:
 *  a. getCommonFieldDefinitions returns [] for another tenant's holder type.
 *  b. getCommonFieldDefinitions with a foreign id mixed into the list behaves
 *     exactly like an unknown id in that list: the intersection is empty and
 *     no field of B is reachable through A's own type.
 *  c. getFilterableFieldDefinitions returns none of B's fields for tenant A.
 *  d. Positive controls for a–c with the owner tenant.
 *
 * WARNING: creates and deletes real data, prefixed `__test_tenantff_`.
 */

import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { eq, like } from "drizzle-orm";
import { db } from "@/lib/db";
import { tenants, fieldDefinitions } from "@/lib/db/schema";

import { createTenant } from "../tenants";
import { createHolderType } from "../holder-types";
import { getCommonFieldDefinitions } from "../common-fields";
import { getFilterableFieldDefinitions } from "../action-history";
import type { Tenant, HolderTypeWithFields } from "../types";

// ─── Test fixtures ──────────────────────────────────────────────────────────

const TEST_PREFIX = "__test_tenantff_";

let tenantA: Tenant;
let tenantB: Tenant;
/** Tenant A's holder type: `nombre` + `puntos`. */
let typeA: HolderTypeWithFields;
/** Tenant A's second holder type, sharing `nombre` with `typeA`. */
let typeA2: HolderTypeWithFields;
/** Tenant B's holder type, sharing `nombre` with tenant A's types. */
let typeB: HolderTypeWithFields;

/** Read tenant B's field definition rows directly, bypassing the DAL. */
async function readFieldsOfTypeB() {
  return db
    .select()
    .from(fieldDefinitions)
    .where(eq(fieldDefinitions.holderTypeId, typeB.id))
    .orderBy(fieldDefinitions.position);
}

beforeAll(async () => {
  tenantA = await createTenant({ name: `${TEST_PREFIX}Tenant_A` });
  tenantB = await createTenant({ name: `${TEST_PREFIX}Tenant_B` });

  typeA = await createHolderType(tenantA.id, {
    name: `${TEST_PREFIX}HolderType_A`,
    fieldDefinitions: [
      { name: "nombre", label: "Nombre", fieldType: "text", position: 0 },
      { name: "puntos", label: "Puntos", fieldType: "number", position: 1 },
    ],
  });

  typeA2 = await createHolderType(tenantA.id, {
    name: `${TEST_PREFIX}HolderType_A2`,
    fieldDefinitions: [
      { name: "nombre", label: "Nombre A2", fieldType: "text", position: 0 },
      { name: "zona", label: "Zona", fieldType: "text", position: 1 },
    ],
  });

  // The name + fieldType pair `nombre:text` is shared with tenant A on
  // purpose: an unscoped intersection would silently treat B's field as A's.
  typeB = await createHolderType(tenantB.id, {
    name: `${TEST_PREFIX}HolderType_B`,
    fieldDefinitions: [
      { name: "nombre", label: "Nombre B", fieldType: "text", position: 0 },
      { name: "secreto", label: "Secreto", fieldType: "text", position: 1 },
    ],
  });
});

afterAll(async () => {
  // Cascade-delete both test tenants and all associated data.
  await db.delete(tenants).where(like(tenants.name, `${TEST_PREFIX}%`));
});

// ─── a. getCommonFieldDefinitions, foreign id alone ─────────────────────────

describe("getCommonFieldDefinitions", () => {
  it("returns [] for another tenant's holder type, as for an unknown one", async () => {
    const before = await readFieldsOfTypeB();

    // The unknown-id outcome this denial must match.
    await expect(
      getCommonFieldDefinitions([randomUUID()], tenantA.id),
    ).resolves.toEqual([]);

    await expect(
      getCommonFieldDefinitions([typeB.id], tenantA.id),
    ).resolves.toEqual([]);

    expect(await readFieldsOfTypeB()).toEqual(before);
  });

  // ─── b. …mixed into a list with the caller's own holder type ───────────────

  it("treats a foreign id in the list exactly like an unknown id", async () => {
    const withUnknown = await getCommonFieldDefinitions(
      [typeA.id, randomUUID()],
      tenantA.id,
    );
    const withForeign = await getCommonFieldDefinitions(
      [typeA.id, typeB.id],
      tenantA.id,
    );

    // A holder type that contributes no field empties the intersection — that is
    // today's behaviour for an id that does not exist, and a foreign id must
    // not be treated more generously than that.
    expect(withUnknown).toEqual([]);
    expect(withForeign).toEqual(withUnknown);
  });

  it("never reaches a field of tenant B through tenant A's own holder type", async () => {
    const fieldIdsOfB = (await readFieldsOfTypeB()).map((f) => f.id);

    const results = await Promise.all([
      getCommonFieldDefinitions([typeA.id, typeB.id], tenantA.id),
      getCommonFieldDefinitions([typeB.id, typeA.id], tenantA.id),
      getCommonFieldDefinitions([typeB.id], tenantA.id),
    ]);

    for (const result of results) {
      const returnedIds = result.flatMap((f) => f.fieldDefinitionIds);
      for (const idOfB of fieldIdsOfB) {
        expect(returnedIds).not.toContain(idOfB);
      }
      expect(result.map((f) => f.label)).not.toContain("Nombre B");
    }
  });

  // ─── d. Positive controls ────────────────────────────────────────────────

  it("returns a single holder type's filterable fields for its owner tenant", async () => {
    const fields = await getCommonFieldDefinitions([typeA.id], tenantA.id);
    expect(fields.map((f) => f.name)).toEqual(["nombre", "puntos"]);
    expect(fields[0].fieldDefinitionIds).toEqual([
      typeA.fieldDefinitions[0].id,
    ]);
  });

  it("intersects two holder types of the owner tenant", async () => {
    const fields = await getCommonFieldDefinitions(
      [typeA.id, typeA2.id],
      tenantA.id,
    );
    // Only `nombre:text` is present in both; `puntos` and `zona` are not.
    expect(fields.map((f) => f.name)).toEqual(["nombre"]);
    expect(fields[0].fieldDefinitionIds).toEqual([
      typeA.fieldDefinitions[0].id,
      typeA2.fieldDefinitions[0].id,
    ]);
  });

  it("returns tenant B's own fields to tenant B", async () => {
    const fields = await getCommonFieldDefinitions([typeB.id], tenantB.id);
    expect(fields.map((f) => f.name)).toEqual(["nombre", "secreto"]);
  });
});

// ─── c. getFilterableFieldDefinitions ───────────────────────────────────────

describe("getFilterableFieldDefinitions", () => {
  it("returns [] for another tenant's holder type, as for an unknown one", async () => {
    const before = await readFieldsOfTypeB();

    await expect(
      getFilterableFieldDefinitions(randomUUID(), tenantA.id),
    ).resolves.toEqual([]);

    await expect(
      getFilterableFieldDefinitions(typeB.id, tenantA.id),
    ).resolves.toEqual([]);

    expect(await readFieldsOfTypeB()).toEqual(before);
  });

  // ─── d. Positive controls ────────────────────────────────────────────────

  it("returns the holder type's fields for its owner tenant", async () => {
    const fields = await getFilterableFieldDefinitions(typeB.id, tenantB.id);
    expect(fields.map((f) => f.name)).toEqual(["nombre", "secreto"]);
    expect(fields.map((f) => f.id)).toEqual(
      typeB.fieldDefinitions.map((f) => f.id),
    );
  });

  it("returns tenant A's fields to tenant A", async () => {
    const fields = await getFilterableFieldDefinitions(typeA.id, tenantA.id);
    expect(fields.map((f) => f.name)).toEqual(["nombre", "puntos"]);
  });
});
