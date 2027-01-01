/**
 * Integration tests for tenant isolation on scan validations.
 *
 * `scan_validations` reach their tenant only through
 * `holder_type_id → holder_types.tenant_id`, so a missing join lets a master of
 * tenant A read or change tenant B's rules with nothing failing. A foreign
 * error-level rule is the worst case: every operational scan of B's holder type
 * would halt or pause its auto-actions and show A's message to B's operators.
 * These tests are the evidence that the join is there.
 *
 * For each function: a denial case (tenant A passes one of B's ids → the same
 * outcome as an unknown id, and B's rows read back unchanged) and a positive
 * control (the owner tenant succeeds).
 *
 * Covered:
 *  a. createScanValidation refuses another tenant's holder type and writes no rule.
 *  b. updateScanValidation refuses another tenant's rule.
 *  c. deactivateScanValidation refuses another tenant's rule.
 *  d. reorderScanValidations refuses another tenant's holder type, and moves
 *     nothing when B's rule ids are passed under A's own holder type.
 *  e. getScanValidationsByHolderType returns [] for another tenant's type.
 *  f. Positive controls for a–e with the owner tenant.
 *
 * WARNING: creates and deletes real data, prefixed `__test_tenantsv_`.
 */

import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { asc, eq, like } from "drizzle-orm";
import { db } from "@/lib/db";
import { tenants, scanValidations } from "@/lib/db/schema";

import { createTenant } from "../tenants";
import { createHolderType } from "../holder-types";
import {
  createScanValidation,
  updateScanValidation,
  deactivateScanValidation,
  reorderScanValidations,
  getScanValidationsByHolderType,
} from "../scan-validations";
import { NotFoundError, ValidationError } from "../errors";
import type {
  Tenant,
  HolderTypeWithFields,
  FieldDefinition,
  ScanValidationWithField,
} from "../types";

// ─── Test fixtures ──────────────────────────────────────────────────────────

const TEST_PREFIX = "__test_tenantsv_";

let tenantA: Tenant;
let tenantB: Tenant;
let typeA: HolderTypeWithFields;
let typeB: HolderTypeWithFields;
/** Tenant B's boolean field, the target of every rule of B. */
let fieldB: FieldDefinition;
/** Tenant B's rules at positions 0 and 1 (update, reorder and read cases). */
let ruleB1: ScanValidationWithField;
let ruleB2: ScanValidationWithField;
/** Tenant B's rule at position 2, reserved for the deactivate cases. */
let ruleB3: ScanValidationWithField;

/** Read every rule of a holder type directly, active or not, bypassing the DAL under test. */
async function readRules(holderTypeId: string) {
  return db
    .select()
    .from(scanValidations)
    .where(eq(scanValidations.holderTypeId, holderTypeId))
    .orderBy(asc(scanValidations.createdAt), asc(scanValidations.id));
}

/** Read one rule directly, bypassing the DAL under test. */
async function readRule(id: string) {
  const [row] = await db
    .select()
    .from(scanValidations)
    .where(eq(scanValidations.id, id));
  return row;
}

beforeAll(async () => {
  // Two isolated tenants.
  tenantA = await createTenant({ name: `${TEST_PREFIX}Tenant_A` });
  tenantB = await createTenant({ name: `${TEST_PREFIX}Tenant_B` });

  typeA = await createHolderType(tenantA.id, {
    name: `${TEST_PREFIX}HolderType_A`,
    fieldDefinitions: [
      { name: "activo", label: "Activo", fieldType: "boolean", position: 0 },
    ],
  });

  typeB = await createHolderType(tenantB.id, {
    name: `${TEST_PREFIX}HolderType_B`,
    fieldDefinitions: [
      { name: "vigente", label: "Vigente", fieldType: "boolean", position: 0 },
    ],
  });
  [fieldB] = typeB.fieldDefinitions;

  ruleB1 = await createScanValidation(typeB.id, tenantB.id, {
    fieldDefinitionId: fieldB.id,
    rule: "boolean_is_true",
    errorMessage: "Regla B1",
    severity: "warning",
  });
  ruleB2 = await createScanValidation(typeB.id, tenantB.id, {
    fieldDefinitionId: fieldB.id,
    rule: "boolean_is_true",
    errorMessage: "Regla B2",
    severity: "warning",
  });
  ruleB3 = await createScanValidation(typeB.id, tenantB.id, {
    fieldDefinitionId: fieldB.id,
    rule: "boolean_is_true",
    errorMessage: "Regla B3",
    severity: "warning",
  });
});

afterAll(async () => {
  // Cascade-delete both test tenants and all associated data.
  await db.delete(tenants).where(like(tenants.name, `${TEST_PREFIX}%`));
});

// ─── a. createScanValidation ────────────────────────────────────────────────

describe("createScanValidation", () => {
  it("refuses another tenant's holder type like an unknown one and leaves B's rule list unchanged", async () => {
    const before = await readRules(typeB.id);

    // The unknown-id outcome this denial must match.
    await expect(
      createScanValidation(randomUUID(), tenantA.id, {
        fieldDefinitionId: fieldB.id,
        rule: "boolean_is_true",
        errorMessage: "Hijacked",
        severity: "error",
      }),
    ).rejects.toThrow(NotFoundError);

    // The worst case: an error-level rule on B's type, targeting B's field.
    await expect(
      createScanValidation(typeB.id, tenantA.id, {
        fieldDefinitionId: fieldB.id,
        rule: "boolean_is_true",
        errorMessage: "Hijacked",
        severity: "error",
      }),
    ).rejects.toThrow(NotFoundError);

    expect(await readRules(typeB.id)).toEqual(before);
  });

  it("keeps the field check: A's own holder type with B's field is refused", async () => {
    const beforeA = await readRules(typeA.id);
    const beforeB = await readRules(typeB.id);

    await expect(
      createScanValidation(typeA.id, tenantA.id, {
        fieldDefinitionId: fieldB.id,
        rule: "boolean_is_true",
        errorMessage: "Hijacked",
      }),
    ).rejects.toThrow(ValidationError);

    expect(await readRules(typeA.id)).toEqual(beforeA);
    expect(await readRules(typeB.id)).toEqual(beforeB);
  });

  it("creates the rule for the holder type's owner tenant", async () => {
    const created = await createScanValidation(typeB.id, tenantB.id, {
      fieldDefinitionId: fieldB.id,
      rule: "boolean_is_false",
      errorMessage: "Regla B4",
      severity: "error",
    });
    expect(created.holderTypeId).toBe(typeB.id);
    expect(created.fieldDefinitionId).toBe(fieldB.id);
    expect(created.severity).toBe("error");
    expect((await readRule(created.id)).errorMessage).toBe("Regla B4");
  });
});

// ─── b. updateScanValidation ────────────────────────────────────────────────

describe("updateScanValidation", () => {
  it("refuses another tenant's rule like an unknown id and leaves it unchanged", async () => {
    const before = await readRule(ruleB1.id);

    await expect(
      updateScanValidation(randomUUID(), tenantA.id, {
        severity: "error",
        errorMessage: "Hijacked",
      }),
    ).rejects.toThrow(NotFoundError);

    await expect(
      updateScanValidation(ruleB1.id, tenantA.id, {
        severity: "error",
        errorMessage: "Hijacked",
      }),
    ).rejects.toThrow(NotFoundError);

    const after = await readRule(ruleB1.id);
    expect(after).toEqual(before);
    expect(after.severity).toBe("warning");
    expect(after.errorMessage).toBe("Regla B1");
  });

  it("updates the rule for its owner tenant", async () => {
    const updated = await updateScanValidation(ruleB1.id, tenantB.id, {
      errorMessage: "Regla B1 editada",
    });
    expect(updated.errorMessage).toBe("Regla B1 editada");
    expect(updated.fieldName).toBe("vigente");
    expect((await readRule(ruleB1.id)).errorMessage).toBe("Regla B1 editada");
  });
});

// ─── c. deactivateScanValidation ────────────────────────────────────────────

describe("deactivateScanValidation", () => {
  it("refuses another tenant's rule like an unknown id and leaves it active", async () => {
    const before = await readRule(ruleB3.id);

    await expect(
      deactivateScanValidation(randomUUID(), tenantA.id),
    ).rejects.toThrow(NotFoundError);

    await expect(
      deactivateScanValidation(ruleB3.id, tenantA.id),
    ).rejects.toThrow(NotFoundError);

    const after = await readRule(ruleB3.id);
    expect(after).toEqual(before);
    expect(after.isActive).toBe(true);
  });

  it("deactivates the rule for its owner tenant", async () => {
    await deactivateScanValidation(ruleB3.id, tenantB.id);
    expect((await readRule(ruleB3.id)).isActive).toBe(false);
  });
});

// ─── d. reorderScanValidations ──────────────────────────────────────────────

describe("reorderScanValidations", () => {
  it("refuses another tenant's holder type like an unknown one and moves nothing", async () => {
    const before = await readRules(typeB.id);

    await expect(
      reorderScanValidations(randomUUID(), tenantA.id, [ruleB2.id, ruleB1.id]),
    ).rejects.toThrow(NotFoundError);

    await expect(
      reorderScanValidations(typeB.id, tenantA.id, [ruleB2.id, ruleB1.id]),
    ).rejects.toThrow(NotFoundError);

    expect(await readRules(typeB.id)).toEqual(before);
  });

  it("moves nothing when B's rule ids are passed under A's own holder type", async () => {
    const before = await readRules(typeB.id);

    await reorderScanValidations(typeA.id, tenantA.id, [ruleB2.id, ruleB1.id]);

    expect(await readRules(typeB.id)).toEqual(before);
  });

  it("reorders the rules for the holder type's owner tenant", async () => {
    expect((await readRule(ruleB1.id)).position).toBe(0);
    expect((await readRule(ruleB2.id)).position).toBe(1);

    await reorderScanValidations(typeB.id, tenantB.id, [ruleB2.id, ruleB1.id]);

    expect((await readRule(ruleB2.id)).position).toBe(0);
    expect((await readRule(ruleB1.id)).position).toBe(1);
  });
});

// ─── e. getScanValidationsByHolderType ────────────────────────────────────────

describe("getScanValidationsByHolderType", () => {
  it("returns [] for another tenant's holder type, as for an unknown one", async () => {
    await expect(
      getScanValidationsByHolderType(randomUUID(), tenantA.id),
    ).resolves.toEqual([]);

    await expect(
      getScanValidationsByHolderType(typeB.id, tenantA.id),
    ).resolves.toEqual([]);
  });

  it("returns the holder type's active rules in order for its owner tenant", async () => {
    const rules = await getScanValidationsByHolderType(typeB.id, tenantB.id);
    const expected = (await readRules(typeB.id))
      .filter((r) => r.isActive)
      .sort((x, y) => x.position - y.position)
      .map((r) => r.id);

    // `ruleB3` is deactivated above; the active filter still applies.
    expect(rules.map((r) => r.id)).toEqual(expected);
    expect(expected).toContain(ruleB1.id);
    expect(expected).not.toContain(ruleB3.id);
  });
});
