/**
 * Integration tests for tenant isolation on card-design ↔ holder-type links.
 *
 * `linkDesignToHolderType` scoped the design by its `tenant_id` but took the
 * holder type id from the client unchecked, and looked for an existing link by
 * `(holder_type_id, kind)` with no tenant at all. A master of tenant A could
 * therefore insert a link on tenant B's holder type — a row B can neither see
 * nor unlink — and `validateDesignAgainstHolderType` read B's field definitions
 * by `holder_type_id` alone, which told A which of B's field ids exist and what
 * type they are. Nothing failed. These tests are the evidence that both ids
 * are checked against the tenant.
 *
 * For each function: a denial case (tenant A passes one of B's ids → the same
 * outcome as an unknown id, and nothing is written) and a positive control
 * (the owner tenant succeeds).
 *
 * Covered:
 *  a. linkDesignToHolderType refuses another tenant's holder type like an unknown
 *     one, refuses another tenant's design, and writes no link row.
 *  b. linkDesignToHolderType ignores a cross-tenant link row of the kind written
 *     before this fix: its design id no longer leaks into the caller's error.
 *  c. validateDesignAgainstHolderType resolves none of another tenant's fields,
 *     exactly as for an unknown holder type.
 *  d. Positive controls: the owner links, the one-per-kind rule still fires,
 *     and validation against the owner's own holder type resolves its fields.
 *
 * WARNING: creates and deletes real data, prefixed `__test_tenantdsg_`.
 */

import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { eq, like } from "drizzle-orm";
import { db } from "@/lib/db";
import { tenants, holderTypeDesigns } from "@/lib/db/schema";
import { createDefaultLayout } from "@/lib/card-designs/types";
import type { CardDesignLayout, TextNode } from "@/lib/card-designs/types";

import { createTenant } from "../tenants";
import { createHolderType } from "../holder-types";
import {
  createCardDesign,
  updateCardDesign,
  linkDesignToHolderType,
  validateDesignAgainstHolderType,
} from "../card-designs";
import { NotFoundError, ValidationError } from "../errors";
import type { CardDesign, HolderTypeWithFields, FieldDefinition, Tenant } from "../types";

// ─── Test fixtures ──────────────────────────────────────────────────────────

const TEST_PREFIX = "__test_tenantdsg_";

let tenantA: Tenant;
let tenantB: Tenant;
let typeA: HolderTypeWithFields;
let typeB: HolderTypeWithFields;
let fieldA: FieldDefinition;
let fieldB: FieldDefinition;
/** Tenant A's design, bound to A's own field (link cases, positive control). */
let designA: CardDesign;
/** Tenant A's second design: the one-per-kind rule and the probe below. */
let designProbeA: CardDesign;
/** Tenant B's design, bound to B's own field. */
let designB: CardDesign;

/**
 * A design layout with a single text node bound to `fieldDefinitionId`.
 * `validateDesignAgainstHolderType` reports the id as missing whenever the field
 * does not resolve on the target holder type.
 */
function layoutBoundTo(fieldDefinitionId: string): CardDesignLayout {
  const node: TextNode = {
    id: randomUUID(),
    type: "text",
    x: 10,
    y: 10,
    width: 40,
    height: 10,
    rotation: 0,
    zIndex: 0,
    locked: false,
    content: { source: "field", fieldDefinitionId },
    style: {
      fontFamily: "Arial",
      fontSize: 12,
      color: "#000000",
      align: "left",
      multiline: false,
      overflow: "truncate",
    },
  };
  return { ...createDefaultLayout(85.6, 54, "mm"), nodes: [node] };
}

/** Read every link row of a holder type directly, whatever its `tenant_id`. */
async function readLinks(holderTypeId: string) {
  return db
    .select()
    .from(holderTypeDesigns)
    .where(eq(holderTypeDesigns.holderTypeId, holderTypeId));
}

/** Create a design of `kind` for a tenant, bound to `fieldDefinitionId`. */
async function seedDesign(
  tenantId: string,
  name: string,
  kind: "card" | "passbook",
  fieldDefinitionId: string,
): Promise<CardDesign> {
  const design = await createCardDesign(tenantId, {
    name: `${TEST_PREFIX}${name}`,
    kind,
    widthUnits: 85.6,
    heightUnits: 54,
    unit: "mm",
  });
  return updateCardDesign(tenantId, design.id, {
    layout: layoutBoundTo(fieldDefinitionId) as unknown as Record<string, unknown>,
  });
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
    ],
  });
  [fieldB] = typeB.fieldDefinitions;

  designA = await seedDesign(tenantA.id, "Design_A", "card", fieldA.id);
  // A's probe design binds one of B's field ids: what an unscoped validation
  // would confirm for the attacker.
  designProbeA = await seedDesign(tenantA.id, "Design_A_probe", "card", fieldB.id);
  designB = await seedDesign(tenantB.id, "Design_B", "card", fieldB.id);
});

afterAll(async () => {
  // Cascade-delete both test tenants and all associated data.
  await db.delete(tenants).where(like(tenants.name, `${TEST_PREFIX}%`));
});

// ─── a–b. linkDesignToHolderType ──────────────────────────────────────────────

describe("linkDesignToHolderType", () => {
  it("refuses another tenant's holder type like an unknown one and writes no link", async () => {
    // The unknown-id outcome this denial must match.
    await expect(
      linkDesignToHolderType(tenantA.id, designA.id, randomUUID()),
    ).rejects.toThrow(NotFoundError);

    await expect(
      linkDesignToHolderType(tenantA.id, designA.id, typeB.id),
    ).rejects.toThrow(NotFoundError);

    // The design scope, unchanged: B's design is not A's to link.
    await expect(
      linkDesignToHolderType(tenantA.id, designB.id, typeA.id),
    ).rejects.toThrow(NotFoundError);

    expect(await readLinks(typeB.id)).toEqual([]);
    expect(await readLinks(typeA.id)).toEqual([]);
  });

  it("does not report a cross-tenant link row as the occupant of the slot", async () => {
    // A passbook link under A's holder type carrying B's tenant id: what the
    // unscoped insert could write before this fix. The DAL now refuses to
    // create one, so it is inserted directly.
    const foreignDesign = await seedDesign(
      tenantB.id,
      "Design_B_pb",
      "passbook",
      fieldB.id,
    );
    const ownDesign = await seedDesign(
      tenantA.id,
      "Design_A_pb",
      "passbook",
      fieldA.id,
    );
    const [stray] = await db
      .insert(holderTypeDesigns)
      .values({
        tenantId: tenantB.id,
        holderTypeId: typeA.id,
        cardDesignId: foreignDesign.id,
        kind: "passbook",
      })
      .returning();

    try {
      // A links its own passbook design to its own holder type. The slot is
      // taken by B's row, so the link still fails — but on the database's
      // `(holder_type_id, kind)` constraint, not with a ValidationError naming
      // B's design, which is what the tenant-less check used to report.
      const error = await linkDesignToHolderType(
        tenantA.id,
        ownDesign.id,
        typeA.id,
      ).then(
        () => null,
        (e: unknown) => e,
      );

      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(ValidationError);
      expect((error as Error).message).not.toContain(foreignDesign.id);

      // Nothing of A's was written under the occupied slot.
      const links = await readLinks(typeA.id);
      expect(links.map((l) => [l.id, l.tenantId])).toEqual([
        [stray.id, tenantB.id],
      ]);
    } finally {
      await db.delete(holderTypeDesigns).where(eq(holderTypeDesigns.id, stray.id));
    }
  });

  it("links the owner tenant's design and keeps the one-per-kind rule", async () => {
    const link = await linkDesignToHolderType(tenantA.id, designA.id, typeA.id);
    expect([link.tenantId, link.holderTypeId, link.cardDesignId, link.kind]).toEqual([
      tenantA.id,
      typeA.id,
      designA.id,
      "card",
    ]);

    // Same tenant, same holder type, same kind: still refused, by the check.
    await expect(
      linkDesignToHolderType(tenantA.id, designProbeA.id, typeA.id),
    ).rejects.toThrow(ValidationError);

    // Tenant B links its own design to its own holder type, unaffected.
    const linkB = await linkDesignToHolderType(tenantB.id, designB.id, typeB.id);
    expect([linkB.tenantId, linkB.holderTypeId]).toEqual([tenantB.id, typeB.id]);

    expect((await readLinks(typeA.id)).map((l) => l.cardDesignId)).toEqual([
      designA.id,
    ]);
    expect((await readLinks(typeB.id)).map((l) => l.cardDesignId)).toEqual([
      designB.id,
    ]);
  });
});

// ─── c–d. validateDesignAgainstHolderType ─────────────────────────────────────

describe("validateDesignAgainstHolderType", () => {
  it("resolves none of another tenant's fields, like an unknown holder type", async () => {
    // The unknown-id outcome this denial must match: the bound field is
    // reported missing.
    const unknown = await validateDesignAgainstHolderType(
      tenantA.id,
      designProbeA.id,
      randomUUID(),
    );
    expect(unknown).toEqual({ ok: false, missingFieldBindings: [fieldB.id] });

    // The same design bound to B's real field id, against B's real holder type:
    // unscoped, this resolved and confirmed the field to tenant A.
    const foreign = await validateDesignAgainstHolderType(
      tenantA.id,
      designProbeA.id,
      typeB.id,
    );
    expect(foreign).toEqual(unknown);
  });

  it("resolves the owner tenant's own fields", async () => {
    expect(
      await validateDesignAgainstHolderType(tenantA.id, designA.id, typeA.id),
    ).toEqual({ ok: true, missingFieldBindings: [] });

    expect(
      await validateDesignAgainstHolderType(tenantB.id, designB.id, typeB.id),
    ).toEqual({ ok: true, missingFieldBindings: [] });
  });
});
