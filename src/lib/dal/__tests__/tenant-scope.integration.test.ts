/**
 * Integration tests for the holder-type child-table tenant scope.
 *
 * `holderTypeInTenant` and `assertHolderTypeInTenant` are the one predicate every
 * tenant fix on `field_definitions`, `action_definitions` and
 * `scan_validations` relies on, so they run against the dedicated `acs_test`
 * Postgres rather than a mock.
 *
 * Covered:
 *  1. assertHolderTypeInTenant resolves for the owning tenant.
 *  2. assertHolderTypeInTenant refuses another tenant's holder type with
 *     NotFoundError, without naming either tenant.
 *  3. An archived holder type still belongs to its tenant.
 *  4. holderTypeInTenant returns exactly the tenant's field definitions,
 *     archived types included, and none of the other tenant's.
 *
 * WARNING: creates and deletes real data, prefixed `__test_tenantscope_`.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { eq, like } from "drizzle-orm";
import { db } from "@/lib/db";
import { tenants, holderTypes, fieldDefinitions, user } from "@/lib/db/schema";
import { archiveHolderType } from "@/lib/server/lifecycle";

import { createTenant } from "../tenants";
import { createHolderType } from "../holder-types";
import { holderTypeInTenant, assertHolderTypeInTenant } from "../tenant-scope";
import { NotFoundError } from "../errors";
import type { Tenant, HolderTypeWithFields } from "../types";

// ─── Test fixtures ──────────────────────────────────────────────────────────

const TEST_PREFIX = "__test_tenantscope_";
const USER_ID = `${TEST_PREFIX}user`;

let tenantA: Tenant;
let tenantB: Tenant;
let typeA: HolderTypeWithFields;
let archivedTypeA: HolderTypeWithFields;
let typeB: HolderTypeWithFields;

beforeAll(async () => {
  // Archiving a holder type records who did it, so the actor must exist.
  await db
    .insert(user)
    .values({
      id: USER_ID,
      name: "Tenant Scope",
      email: `${TEST_PREFIX}user@example.com`,
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoNothing();

  // Two isolated tenants.
  tenantA = await createTenant({ name: `${TEST_PREFIX}Tenant_A` });
  tenantB = await createTenant({ name: `${TEST_PREFIX}Tenant_B` });

  typeA = await createHolderType(tenantA.id, {
    name: `${TEST_PREFIX}HolderType_A`,
    fieldDefinitions: [
      { name: "nombre", label: "Nombre", fieldType: "text", position: 0 },
      { name: "saldo", label: "Saldo", fieldType: "number", position: 1 },
    ],
  });

  // A second tenant-A type, moved to the trash through the lifecycle service.
  archivedTypeA = await createHolderType(tenantA.id, {
    name: `${TEST_PREFIX}HolderType_A_Archived`,
    fieldDefinitions: [
      { name: "antiguo", label: "Antiguo", fieldType: "text", position: 0 },
    ],
  });
  await archiveHolderType(archivedTypeA.id, {
    userId: USER_ID,
    tenantId: tenantA.id,
  });

  typeB = await createHolderType(tenantB.id, {
    name: `${TEST_PREFIX}HolderType_B`,
    fieldDefinitions: [
      { name: "nombre", label: "Nombre", fieldType: "text", position: 0 },
    ],
  });
});

afterAll(async () => {
  // Cascade-delete both test tenants and all associated data, then the actor.
  await db.delete(tenants).where(like(tenants.name, `${TEST_PREFIX}%`));
  await db.delete(user).where(eq(user.id, USER_ID));
});

// ─── assertHolderTypeInTenant ─────────────────────────────────────────────────

describe("assertHolderTypeInTenant", () => {
  it("resolves for a holder type of the same tenant", async () => {
    await expect(
      assertHolderTypeInTenant(typeA.id, tenantA.id),
    ).resolves.toBeUndefined();
  });

  it("rejects another tenant's holder type with NotFoundError", async () => {
    const error = await assertHolderTypeInTenant(typeB.id, tenantA.id).catch(
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(NotFoundError);
    // The refusal must not leak which tenant was asked or which one owns it.
    expect((error as NotFoundError).message).not.toContain(tenantA.id);
    expect((error as NotFoundError).message).not.toContain(tenantB.id);
  });

  it("resolves for an archived holder type of the same tenant", async () => {
    const [row] = await db
      .select({ status: holderTypes.status })
      .from(holderTypes)
      .where(eq(holderTypes.id, archivedTypeA.id));
    expect(row.status).toBe("archived");

    await expect(
      assertHolderTypeInTenant(archivedTypeA.id, tenantA.id),
    ).resolves.toBeUndefined();
  });
});

// ─── holderTypeInTenant ───────────────────────────────────────────────────────

describe("holderTypeInTenant", () => {
  it("selects the tenant's field definitions and none of another tenant's", async () => {
    const rows = await db
      .select()
      .from(fieldDefinitions)
      .where(holderTypeInTenant(fieldDefinitions.holderTypeId, tenantA.id));
    const ids = rows.map((r) => r.id).sort();

    const expected = [
      ...typeA.fieldDefinitions,
      ...archivedTypeA.fieldDefinitions,
    ]
      .map((fd) => fd.id)
      .sort();
    expect(ids).toEqual(expected);

    for (const fd of typeB.fieldDefinitions) {
      expect(ids).not.toContain(fd.id);
    }
  });
});
