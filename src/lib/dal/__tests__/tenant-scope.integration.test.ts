/**
 * Integration tests for the card-type child-table tenant scope.
 *
 * `cardTypeInTenant` and `assertCardTypeInTenant` are the one predicate every
 * tenant fix on `field_definitions`, `action_definitions` and
 * `scan_validations` relies on, so they run against the dedicated `acs_test`
 * Postgres rather than a mock.
 *
 * Covered:
 *  1. assertCardTypeInTenant resolves for the owning tenant.
 *  2. assertCardTypeInTenant refuses another tenant's card type with
 *     NotFoundError, without naming either tenant.
 *  3. An archived card type still belongs to its tenant.
 *  4. cardTypeInTenant returns exactly the tenant's field definitions,
 *     archived types included, and none of the other tenant's.
 *
 * WARNING: creates and deletes real data, prefixed `__test_tenantscope_`.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { eq, like } from "drizzle-orm";
import { db } from "@/lib/db";
import { tenants, cardTypes, fieldDefinitions, user } from "@/lib/db/schema";
import { archiveCardType } from "@/lib/server/lifecycle";

import { createTenant } from "../tenants";
import { createCardType } from "../card-types";
import { cardTypeInTenant, assertCardTypeInTenant } from "../tenant-scope";
import { NotFoundError } from "../errors";
import type { Tenant, CardTypeWithFields } from "../types";

// ─── Test fixtures ──────────────────────────────────────────────────────────

const TEST_PREFIX = "__test_tenantscope_";
const USER_ID = `${TEST_PREFIX}user`;

let tenantA: Tenant;
let tenantB: Tenant;
let typeA: CardTypeWithFields;
let archivedTypeA: CardTypeWithFields;
let typeB: CardTypeWithFields;

beforeAll(async () => {
  // Archiving a card type records who did it, so the actor must exist.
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

  typeA = await createCardType(tenantA.id, {
    name: `${TEST_PREFIX}CardType_A`,
    fieldDefinitions: [
      { name: "nombre", label: "Nombre", fieldType: "text", position: 0 },
      { name: "saldo", label: "Saldo", fieldType: "number", position: 1 },
    ],
  });

  // A second tenant-A type, moved to the trash through the lifecycle service.
  archivedTypeA = await createCardType(tenantA.id, {
    name: `${TEST_PREFIX}CardType_A_Archived`,
    fieldDefinitions: [
      { name: "antiguo", label: "Antiguo", fieldType: "text", position: 0 },
    ],
  });
  await archiveCardType(archivedTypeA.id, {
    userId: USER_ID,
    tenantId: tenantA.id,
  });

  typeB = await createCardType(tenantB.id, {
    name: `${TEST_PREFIX}CardType_B`,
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

// ─── assertCardTypeInTenant ─────────────────────────────────────────────────

describe("assertCardTypeInTenant", () => {
  it("resolves for a card type of the same tenant", async () => {
    await expect(
      assertCardTypeInTenant(typeA.id, tenantA.id),
    ).resolves.toBeUndefined();
  });

  it("rejects another tenant's card type with NotFoundError", async () => {
    const error = await assertCardTypeInTenant(typeB.id, tenantA.id).catch(
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(NotFoundError);
    // The refusal must not leak which tenant was asked or which one owns it.
    expect((error as NotFoundError).message).not.toContain(tenantA.id);
    expect((error as NotFoundError).message).not.toContain(tenantB.id);
  });

  it("resolves for an archived card type of the same tenant", async () => {
    const [row] = await db
      .select({ status: cardTypes.status })
      .from(cardTypes)
      .where(eq(cardTypes.id, archivedTypeA.id));
    expect(row.status).toBe("archived");

    await expect(
      assertCardTypeInTenant(archivedTypeA.id, tenantA.id),
    ).resolves.toBeUndefined();
  });
});

// ─── cardTypeInTenant ───────────────────────────────────────────────────────

describe("cardTypeInTenant", () => {
  it("selects the tenant's field definitions and none of another tenant's", async () => {
    const rows = await db
      .select()
      .from(fieldDefinitions)
      .where(cardTypeInTenant(fieldDefinitions.cardTypeId, tenantA.id));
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
