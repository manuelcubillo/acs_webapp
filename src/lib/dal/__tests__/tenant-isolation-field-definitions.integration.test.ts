/**
 * Integration tests for tenant isolation on field definitions and holder creation.
 *
 * `field_definitions` reach their tenant only through
 * `holder_type_id → holder_types.tenant_id`, so a missing join lets a master of
 * tenant A read or change tenant B's configuration with nothing failing. These
 * tests are the evidence that the join is there.
 *
 * For each function: a denial case (tenant A passes one of B's ids → the same
 * outcome as an unknown id, and B's rows read back unchanged) and a positive
 * control (the owner tenant succeeds).
 *
 * Covered:
 *  a. updateFieldDefinition refuses another tenant's field.
 *  b. deactivateFieldDefinition refuses another tenant's field.
 *  c. getFieldDefinitionsByHolderType returns [] for another tenant's type.
 *  d. hasExistingValues reports false for another tenant's field with values.
 *  e. createHolder refuses another tenant's holder type and writes no holder.
 *  f. updateFieldDefinition / deactivateFieldDefinition refuse a system field
 *     of the caller's own tenant.
 *  g. Positive controls for a–e with the owner tenant.
 *
 * WARNING: creates and deletes real data, prefixed `__test_tenantfd_`.
 */

import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { and, eq, like } from "drizzle-orm";
import { db } from "@/lib/db";
import { tenants, holders, fieldDefinitions } from "@/lib/db/schema";
import { enablePresenceControl } from "@/lib/server/presence/provisioning";

import { createTenant } from "../tenants";
import { createHolderType } from "../holder-types";
import {
  hasExistingValues,
  getFieldDefinitionsByHolderType,
  updateFieldDefinition,
  deactivateFieldDefinition,
} from "../field-definitions";
import { createHolder } from "../holders";
import { NotFoundError, ForbiddenOperationError } from "../errors";
import type { Tenant, HolderTypeWithFields, FieldDefinition } from "../types";

// ─── Test fixtures ──────────────────────────────────────────────────────────

const TEST_PREFIX = "__test_tenantfd_";

let tenantA: Tenant;
let tenantB: Tenant;
let typeA: HolderTypeWithFields;
let typeB: HolderTypeWithFields;
/** Tenant B's field with a stored value (update, read and values cases). */
let fieldB: FieldDefinition;
/** Tenant B's second field, reserved for the deactivate cases. */
let fieldB2: FieldDefinition;
/** Tenant A's system `__presence` field, provisioned by feature code. */
let systemFieldIdA: string;

/** Read a field definition row directly, bypassing the DAL under test. */
async function readField(id: string) {
  const [row] = await db
    .select()
    .from(fieldDefinitions)
    .where(eq(fieldDefinitions.id, id));
  return row;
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

  typeB = await createHolderType(tenantB.id, {
    name: `${TEST_PREFIX}HolderType_B`,
    fieldDefinitions: [
      { name: "nota", label: "Nota", fieldType: "text", position: 0 },
      { name: "extra", label: "Extra", fieldType: "text", position: 1 },
    ],
  });
  [fieldB, fieldB2] = typeB.fieldDefinitions;

  // Tenant B's field holds a value, so `hasExistingValues` has something to find.
  await createHolder(typeB.id, tenantB.id, `${TEST_PREFIX}B001`, {
    [fieldB.id]: "valor de B",
  });

  // A real system field in tenant A, the way presence control creates one.
  const presence = await enablePresenceControl(tenantA.id, typeA.id);
  systemFieldIdA = presence.fieldDefinitionId;
});

afterAll(async () => {
  // Cascade-delete both test tenants and all associated data.
  await db.delete(tenants).where(like(tenants.name, `${TEST_PREFIX}%`));
});

// ─── a. updateFieldDefinition ───────────────────────────────────────────────

describe("updateFieldDefinition", () => {
  it("refuses another tenant's field like an unknown id and leaves it unchanged", async () => {
    const before = await readField(fieldB.id);

    // The unknown-id outcome this denial must match.
    await expect(
      updateFieldDefinition(randomUUID(), tenantA.id, { label: "Hijacked" }),
    ).rejects.toThrow(NotFoundError);

    await expect(
      updateFieldDefinition(fieldB.id, tenantA.id, { label: "Hijacked" }),
    ).rejects.toThrow(NotFoundError);

    const after = await readField(fieldB.id);
    expect(after).toEqual(before);
    expect(after.label).toBe("Nota");
  });

  it("updates the field for its owner tenant", async () => {
    const updated = await updateFieldDefinition(fieldB.id, tenantB.id, {
      label: "Nota editada",
    });
    expect(updated.label).toBe("Nota editada");
    expect((await readField(fieldB.id)).label).toBe("Nota editada");
  });
});

// ─── b. deactivateFieldDefinition ───────────────────────────────────────────

describe("deactivateFieldDefinition", () => {
  it("refuses another tenant's field like an unknown id and leaves it active", async () => {
    const before = await readField(fieldB2.id);

    await expect(
      deactivateFieldDefinition(randomUUID(), tenantA.id),
    ).rejects.toThrow(NotFoundError);

    await expect(
      deactivateFieldDefinition(fieldB2.id, tenantA.id),
    ).rejects.toThrow(NotFoundError);

    const after = await readField(fieldB2.id);
    expect(after).toEqual(before);
    expect(after.isActive).toBe(true);
  });

  it("deactivates the field for its owner tenant", async () => {
    const deactivated = await deactivateFieldDefinition(fieldB2.id, tenantB.id);
    expect(deactivated.isActive).toBe(false);
    expect((await readField(fieldB2.id)).isActive).toBe(false);
  });
});

// ─── c. getFieldDefinitionsByHolderType ───────────────────────────────────────

describe("getFieldDefinitionsByHolderType", () => {
  it("returns [] for another tenant's holder type, as for an unknown one", async () => {
    await expect(
      getFieldDefinitionsByHolderType(randomUUID(), tenantA.id),
    ).resolves.toEqual([]);

    await expect(
      getFieldDefinitionsByHolderType(typeB.id, tenantA.id),
    ).resolves.toEqual([]);
  });

  it("returns the holder type's active fields for its owner tenant", async () => {
    const defs = await getFieldDefinitionsByHolderType(typeB.id, tenantB.id);
    // `fieldB2` is deactivated above; the active filter still applies.
    expect(defs.map((d) => d.id)).toEqual([fieldB.id]);
  });
});

// ─── d. hasExistingValues ───────────────────────────────────────────────────

describe("hasExistingValues", () => {
  it("reports false for another tenant's field even though it has values", async () => {
    await expect(hasExistingValues(randomUUID(), tenantA.id)).resolves.toBe(
      false,
    );
    await expect(hasExistingValues(fieldB.id, tenantA.id)).resolves.toBe(false);
  });

  it("reports true for its owner tenant", async () => {
    await expect(hasExistingValues(fieldB.id, tenantB.id)).resolves.toBe(true);
  });
});

// ─── e. createHolder ──────────────────────────────────────────────────────────

describe("createHolder", () => {
  it("refuses another tenant's holder type like an unknown one and writes no holder", async () => {
    const countBHolders = async () =>
      (
        await db
          .select({ id: holders.id })
          .from(holders)
          .where(eq(holders.holderTypeId, typeB.id))
      ).length;
    const bHoldersBefore = await countBHolders();

    await expect(
      createHolder(randomUUID(), tenantA.id, null, {}),
    ).rejects.toThrow(NotFoundError);

    // Generated code and explicit code alike.
    await expect(createHolder(typeB.id, tenantA.id, null, {})).rejects.toThrow(
      NotFoundError,
    );
    await expect(
      createHolder(typeB.id, tenantA.id, `${TEST_PREFIX}A-FOREIGN`, {}),
    ).rejects.toThrow(NotFoundError);

    const crossTenant = await db
      .select({ id: holders.id })
      .from(holders)
      .where(
        and(eq(holders.tenantId, tenantA.id), eq(holders.holderTypeId, typeB.id)),
      );
    expect(crossTenant).toEqual([]);
    expect(await countBHolders()).toBe(bHoldersBefore);
  });

  it("creates the holder for the holder type's owner tenant", async () => {
    const holder = await createHolder(typeB.id, tenantB.id, null, {
      [fieldB.id]: "otro valor",
    });
    expect(holder.tenantId).toBe(tenantB.id);
    expect(holder.holderTypeId).toBe(typeB.id);
    expect(holder.fields.map((f) => f.fieldDefinitionId)).toEqual([fieldB.id]);
  });
});

// ─── f. System fields ───────────────────────────────────────────────────────

describe("system fields", () => {
  it("refuses to update or deactivate a system field of the caller's own tenant", async () => {
    const before = await readField(systemFieldIdA);
    expect(before.isSystem).toBe(true);

    await expect(
      updateFieldDefinition(systemFieldIdA, tenantA.id, { label: "Renamed" }),
    ).rejects.toThrow(ForbiddenOperationError);
    await expect(
      deactivateFieldDefinition(systemFieldIdA, tenantA.id),
    ).rejects.toThrow(ForbiddenOperationError);

    expect(await readField(systemFieldIdA)).toEqual(before);
  });

  it("still refuses another tenant's system field as unknown, not as forbidden", async () => {
    await expect(
      updateFieldDefinition(systemFieldIdA, tenantB.id, { label: "Renamed" }),
    ).rejects.toThrow(NotFoundError);
  });
});
