/**
 * Integration tests for the phase-3 holder search status filter and the live-holder
 * count helper. Both are pure SQL, so they run against the real Dockerized
 * Postgres (same harness as the other lifecycle integration tests).
 *
 * Covered:
 *  1. searchHolders status filter: `all` (default), `active`, `inactive`.
 *  2. `inactive` groups inactive + expired (they behave identically).
 *  3. archived holders never appear in search, regardless of status.
 *  4. countLiveHoldersForHolderType counts every non-archived holder of the type.
 *
 * WARNING: creates and deletes real data, prefixed `__test_searchstatus_`.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";

import { eq, like } from "drizzle-orm";
import { db } from "@/lib/db";
import { tenants, holders, user } from "@/lib/db/schema";
import { createTenant } from "@/lib/dal/tenants";
import { createHolderType } from "@/lib/dal/holder-types";
import {
  createHolder,
  searchHolders,
  countLiveHoldersForHolderType,
} from "@/lib/dal/holders";
import { archiveHolder } from "@/lib/server/lifecycle";
import type { Tenant, HolderType, Holder } from "@/lib/dal/types";

const PREFIX = "__test_searchstatus_";
const USER_ID = `${PREFIX}user`;

let tenant: Tenant;
let holderType: HolderType;

/** Create a holder and force a non-archived status directly. */
async function makeHolder(code: string, status: Holder["status"] = "active") {
  const holder = await createHolder(holderType.id, tenant.id, `${PREFIX}${code}`, {});
  if (status !== "active" && status !== "archived") {
    await db.update(holders).set({ status }).where(eq(holders.id, holder.id));
  }
  return holder;
}

beforeAll(async () => {
  await db
    .insert(user)
    .values({
      id: USER_ID,
      name: "Search Status Test",
      email: `${PREFIX}user@example.com`,
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoNothing();

  tenant = await createTenant({ name: `${PREFIX}Tenant` });
  holderType = await createHolderType(tenant.id, { name: `${PREFIX}Type` });
});

beforeEach(async () => {
  await db.delete(holders).where(eq(holders.tenantId, tenant.id));
});

afterAll(async () => {
  await db.delete(tenants).where(like(tenants.name, `${PREFIX}%`));
  await db.delete(user).where(eq(user.id, USER_ID));
});

/** Seed the standard mix: 2 active, 1 inactive, 1 expired, 1 archived. */
async function seedMix() {
  await makeHolder("A1", "active");
  await makeHolder("A2", "active");
  await makeHolder("I1", "inactive");
  await makeHolder("E1", "expired");
  const toArchive = await makeHolder("X1", "active");
  await archiveHolder(toArchive.id, { userId: USER_ID, tenantId: tenant.id });
}

describe("searchHolders status filter", () => {
  it("`all` returns every non-archived holder (active + inactive + expired)", async () => {
    await seedMix();
    const res = await searchHolders([holderType.id], tenant.id, { status: "all" });
    expect(res.total).toBe(4);
    expect(res.data.every((c) => c.status !== "archived")).toBe(true);
  });

  it("undefined status behaves like `all`", async () => {
    await seedMix();
    const res = await searchHolders([holderType.id], tenant.id, {});
    expect(res.total).toBe(4);
  });

  it("`active` returns only active holders", async () => {
    await seedMix();
    const res = await searchHolders([holderType.id], tenant.id, { status: "active" });
    expect(res.total).toBe(2);
    expect(res.data.every((c) => c.status === "active")).toBe(true);
  });

  it("`inactive` groups inactive + expired", async () => {
    await seedMix();
    const res = await searchHolders([holderType.id], tenant.id, {
      status: "inactive",
    });
    expect(res.total).toBe(2);
    expect(
      res.data.every((c) => c.status === "inactive" || c.status === "expired"),
    ).toBe(true);
  });

  it("archived holders never appear, whatever the status filter", async () => {
    await seedMix();
    for (const status of ["all", "active", "inactive"] as const) {
      const res = await searchHolders([holderType.id], tenant.id, { status });
      expect(res.data.some((c) => c.status === "archived")).toBe(false);
    }
  });
});

describe("countLiveHoldersForHolderType", () => {
  it("counts every non-archived holder of the type", async () => {
    await seedMix();
    expect(await countLiveHoldersForHolderType(holderType.id, tenant.id)).toBe(4);
  });

  it("drops as holders are archived", async () => {
    const c = await makeHolder("L1", "active");
    await makeHolder("L2", "inactive");
    expect(await countLiveHoldersForHolderType(holderType.id, tenant.id)).toBe(2);

    await archiveHolder(c.id, { userId: USER_ID, tenantId: tenant.id });
    expect(await countLiveHoldersForHolderType(holderType.id, tenant.id)).toBe(1);
  });

  it("is zero for a type with no live holders", async () => {
    expect(await countLiveHoldersForHolderType(holderType.id, tenant.id)).toBe(0);
  });
});
