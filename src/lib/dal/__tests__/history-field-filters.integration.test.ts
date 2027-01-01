/**
 * Integration tests for field-level filters in the action history query.
 *
 * The filters are pure SQL (correlated EXISTS over `field_values`), so they run
 * against the real Dockerized Postgres, like the other DAL integration tests.
 *
 * Covered:
 *  1. A field filter applies with NO holder type selected — the regression fixed
 *     here: `buildWhere` used to drop it silently unless `holderTypeIds` was set.
 *  2. The same filter combined with `holderTypeIds` still narrows to that type.
 *  3. `fieldDefinitionIds` spanning two holder types matches logs from both.
 *
 * WARNING: creates and deletes real data, prefixed `__test_histfieldfilter_`.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { eq, like } from "drizzle-orm";
import { db } from "@/lib/db";
import { tenants, user, actionLogs } from "@/lib/db/schema";
import { createTenant } from "@/lib/dal/tenants";
import { createHolderType } from "@/lib/dal/holder-types";
import { addFieldDefinition } from "@/lib/dal/field-definitions";
import { createHolder } from "@/lib/dal/holders";
import { getActionHistory } from "@/lib/dal/action-history";
import type { Tenant, HolderType, FieldDefinition } from "@/lib/dal/types";

const PREFIX = "__test_histfieldfilter_";
const USER_ID = `${PREFIX}user`;
const PAGE = { page: 1, pageSize: 50 };

let tenant: Tenant;
let typeA: HolderType;
let typeB: HolderType;
/** "nombre" text field — same name + fieldType in both types, so it is common. */
let nameFieldA: FieldDefinition;
let nameFieldB: FieldDefinition;

/** Create a holder with a `nombre` value and one scan log pointing at it. */
async function makeHolderWithLog(
  holderType: HolderType,
  nameField: FieldDefinition,
  code: string,
  nombre: string,
) {
  const holder = await createHolder(holderType.id, tenant.id, `${PREFIX}${code}`, {
    [nameField.id]: nombre,
  });
  await db.insert(actionLogs).values({
    tenantId: tenant.id,
    holderId: holder.id,
    logType: "scan",
    executedBy: USER_ID,
  });
  return holder;
}

beforeAll(async () => {
  await db
    .insert(user)
    .values({
      id: USER_ID,
      name: "History Field Filter Test",
      email: `${PREFIX}user@example.com`,
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoNothing();

  tenant = await createTenant({ name: `${PREFIX}Tenant` });

  typeA = await createHolderType(tenant.id, { name: `${PREFIX}TypeA` });
  typeB = await createHolderType(tenant.id, { name: `${PREFIX}TypeB` });

  nameFieldA = await addFieldDefinition(typeA.id, {
    name: "nombre",
    label: "Nombre",
    fieldType: "text",
  });
  nameFieldB = await addFieldDefinition(typeB.id, {
    name: "nombre",
    label: "Nombre",
    fieldType: "text",
  });

  // 3 holders / 3 scan logs: two match "Alic", one does not, split across types.
  await makeHolderWithLog(typeA, nameFieldA, "A1", "Alicia");
  await makeHolderWithLog(typeA, nameFieldA, "A2", "Bruno");
  await makeHolderWithLog(typeB, nameFieldB, "B1", "Alicia");
});

afterAll(async () => {
  await db.delete(tenants).where(like(tenants.name, `${PREFIX}%`));
  await db.delete(user).where(eq(user.id, USER_ID));
});

describe("getActionHistory field filters", () => {
  it("baseline: no filters returns every log for the tenant", async () => {
    const res = await getActionHistory(tenant.id, {}, PAGE);
    expect(res.total).toBe(3);
  });

  it("applies a field filter with NO holder type selected", async () => {
    const res = await getActionHistory(
      tenant.id,
      {
        fieldFilters: [
          {
            fieldDefinitionIds: [nameFieldA.id, nameFieldB.id],
            operator: "contains",
            value: "Alic",
          },
        ],
      },
      PAGE,
    );

    expect(res.total).toBe(2);
    expect(res.data.map((e) => e.holderCode).sort()).toEqual([
      `${PREFIX}A1`,
      `${PREFIX}B1`,
    ]);
  });

  it("still narrows to the selected holder type when one is given", async () => {
    const res = await getActionHistory(
      tenant.id,
      {
        holderTypeIds: [typeA.id],
        fieldFilters: [
          {
            fieldDefinitionIds: [nameFieldA.id, nameFieldB.id],
            operator: "contains",
            value: "Alic",
          },
        ],
      },
      PAGE,
    );

    expect(res.total).toBe(1);
    expect(res.data[0].holderCode).toBe(`${PREFIX}A1`);
  });

  it("a non-matching value filters everything out", async () => {
    const res = await getActionHistory(
      tenant.id,
      {
        fieldFilters: [
          {
            fieldDefinitionIds: [nameFieldA.id, nameFieldB.id],
            operator: "equals_text",
            value: "Nadie",
          },
        ],
      },
      PAGE,
    );

    expect(res.total).toBe(0);
    expect(res.data).toHaveLength(0);
  });

  it("a filter scoped to one type's field id ignores the other type's logs", async () => {
    const res = await getActionHistory(
      tenant.id,
      {
        fieldFilters: [
          {
            fieldDefinitionIds: [nameFieldB.id],
            operator: "contains",
            value: "Alic",
          },
        ],
      },
      PAGE,
    );

    expect(res.total).toBe(1);
    expect(res.data[0].holderCode).toBe(`${PREFIX}B1`);
  });
});
