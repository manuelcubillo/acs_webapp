/**
 * Integration tests for the phase-4 trash listings.
 *
 * `listArchivedHolders` and `listArchivedHolderTypes` are pure SQL (scope + joins +
 * a grouped count), so they run against the real Dockerized Postgres, like the
 * other lifecycle tests.
 *
 * Covered:
 *  1. listArchivedHolders returns only archived holders of the tenant, newest first,
 *     resolving the archiver's name and the archived-via-type flag.
 *  2. listArchivedHolderTypes returns only archived types with the cascade holder
 *     count and the archiver's name.
 *  3. Neither leaks live rows nor another tenant's rows.
 *
 * WARNING: creates and deletes real data, prefixed `__test_archlist_`.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";

import { eq, like } from "drizzle-orm";
import { db } from "@/lib/db";
import { tenants, holderTypes, holders, user } from "@/lib/db/schema";
import { createTenant } from "@/lib/dal/tenants";
import { createHolderType, listArchivedHolderTypes } from "@/lib/dal/holder-types";
import { createHolder, listArchivedHolders } from "@/lib/dal/holders";
import { archiveHolder, archiveHolderType } from "@/lib/server/lifecycle";
import type { Tenant } from "@/lib/dal/types";
import type { LifecycleActor } from "@/lib/server/lifecycle/holders";

const PREFIX = "__test_archlist_";
const USER_ID = `${PREFIX}user`;
const USER_NAME = "Archive Lister";

let tenant: Tenant;
let actor: LifecycleActor;

async function makeType(name: string) {
  return createHolderType(tenant.id, { name: `${PREFIX}${name}` });
}
async function makeHolder(typeId: string, code: string) {
  return createHolder(typeId, tenant.id, `${PREFIX}${code}`, {});
}

beforeAll(async () => {
  await db
    .insert(user)
    .values({
      id: USER_ID,
      name: USER_NAME,
      email: `${PREFIX}user@example.com`,
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoNothing();

  tenant = await createTenant({ name: `${PREFIX}Tenant` });
  actor = { userId: USER_ID, tenantId: tenant.id };
});

beforeEach(async () => {
  await db.delete(holders).where(eq(holders.tenantId, tenant.id));
  await db.delete(holderTypes).where(eq(holderTypes.tenantId, tenant.id));
});

afterAll(async () => {
  await db.delete(tenants).where(like(tenants.name, `${PREFIX}%`));
  await db.delete(user).where(eq(user.id, USER_ID));
});

// ─── Holders ────────────────────────────────────────────────────────────────────

describe("listArchivedHolders", () => {
  it("returns only archived holders, resolving type name and archiver", async () => {
    const type = await makeType("T");
    const archived = await makeHolder(type.id, "A1");
    await makeHolder(type.id, "LIVE"); // active — must not appear
    await archiveHolder(archived.id, actor);

    const rows = await listArchivedHolders(tenant.id);

    expect(rows).toHaveLength(1);
    expect(rows[0].code).toBe(`${PREFIX}A1`);
    expect(rows[0].holderTypeName).toBe(`${PREFIX}T`);
    expect(rows[0].archivedByName).toBe(USER_NAME);
    expect(rows[0].archivedViaType).toBe(false);
  });

  it("flags holders dragged in by a holder type cascade", async () => {
    const type = await makeType("Casc");
    await makeHolder(type.id, "CV1");
    await archiveHolderType(type.id, actor); // cascades the holder

    const rows = await listArchivedHolders(tenant.id);

    expect(rows).toHaveLength(1);
    expect(rows[0].code).toBe(`${PREFIX}CV1`);
    expect(rows[0].archivedViaType).toBe(true);
  });

  it("orders by archive time, most recent first", async () => {
    const type = await makeType("Ord");
    const first = await makeHolder(type.id, "OLD");
    const second = await makeHolder(type.id, "NEW");
    await archiveHolder(first.id, actor);
    await archiveHolder(second.id, actor);

    // Pin distinct archive times so ordering is deterministic.
    await db
      .update(holders)
      .set({ archivedAt: new Date("2026-01-01T00:00:00Z") })
      .where(eq(holders.id, first.id));
    await db
      .update(holders)
      .set({ archivedAt: new Date("2026-02-01T00:00:00Z") })
      .where(eq(holders.id, second.id));

    const rows = await listArchivedHolders(tenant.id);

    expect(rows.map((r) => r.code)).toEqual([`${PREFIX}NEW`, `${PREFIX}OLD`]);
  });

  it("does not leak another tenant's archived holders", async () => {
    const type = await makeType("Mine");
    const mine = await makeHolder(type.id, "M1");
    await archiveHolder(mine.id, actor);

    const other = await createTenant({ name: `${PREFIX}Other` });
    const otherType = await createHolderType(other.id, { name: `${PREFIX}OtherT` });
    const otherHolder = await createHolder(otherType.id, other.id, `${PREFIX}O1`, {});
    await archiveHolder(otherHolder.id, { userId: USER_ID, tenantId: other.id });

    const rows = await listArchivedHolders(tenant.id);

    expect(rows).toHaveLength(1);
    expect(rows[0].code).toBe(`${PREFIX}M1`);
  });
});

// ─── Holder types ───────────────────────────────────────────────────────────────

describe("listArchivedHolderTypes", () => {
  it("returns only archived types with cascade count and archiver", async () => {
    const type = await makeType("Arch");
    await makeHolder(type.id, "AT1");
    await makeHolder(type.id, "AT2");
    await archiveHolderType(type.id, actor);

    await makeType("Alive"); // active type — must not appear

    const rows = await listArchivedHolderTypes(tenant.id);

    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe(`${PREFIX}Arch`);
    expect(rows[0].holderCount).toBe(2);
    expect(rows[0].archivedByName).toBe(USER_NAME);
  });

  it("reports zero holders for an archived type that had none", async () => {
    const type = await makeType("Empty");
    await archiveHolderType(type.id, actor);

    const rows = await listArchivedHolderTypes(tenant.id);

    expect(rows).toHaveLength(1);
    expect(rows[0].holderCount).toBe(0);
  });

  it("does not leak another tenant's archived types", async () => {
    const mine = await makeType("MineT");
    await archiveHolderType(mine.id, actor);

    const other = await createTenant({ name: `${PREFIX}OtherTt` });
    const otherType = await createHolderType(other.id, { name: `${PREFIX}TheirT` });
    await archiveHolderType(otherType.id, { userId: USER_ID, tenantId: other.id });

    const rows = await listArchivedHolderTypes(tenant.id);

    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe(`${PREFIX}MineT`);
  });
});
