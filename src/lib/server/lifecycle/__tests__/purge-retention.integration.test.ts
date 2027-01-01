/**
 * Integration tests for the phase-5 retention purge — the daily job that
 * physically deletes archived rows once their per-tenant retention has elapsed.
 *
 * Runs against the Dockerized `acs_test` Postgres (same harness as the other
 * lifecycle tests): the whole point is the real DELETE + FK cascade + per-tenant
 * retention join, none of which a mock would exercise.
 *
 * Covered:
 *  1. Per-tenant retention is respected and tenants are isolated (a 10-day tenant
 *     purges what a 30-day tenant keeps for the same archive age).
 *  2. An expired archived holder type cascades away its holders, field values and
 *     audit logs.
 *  3. Live rows and rows still within their window are never touched.
 *  4. Idempotence — a second run purges nothing.
 *  5. The per-tenant summary counts (types + holders, cascades included) are right.
 *  6. The cron endpoint: 401 without / with a wrong secret, 200 + summary with
 *     the right secret, and it actually runs the purge.
 *
 * WARNING: creates and deletes real data, prefixed `__test_purgeret_`.
 * `purgeExpiredArchivedRecords()` is global, but it only removes rows past
 * retention; the other test suites archive with a fresh `archived_at`, so their
 * rows are never in range here.
 */

import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  afterEach,
} from "vitest";

// The endpoint reads CRON_SECRET at request time; fix it for the whole suite.
const CRON_SECRET = "test-cron-secret-123";
process.env.CRON_SECRET = CRON_SECRET;

import { NextRequest } from "next/server";
import { eq, like } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  tenants,
  holderTypes,
  holders,
  fieldDefinitions,
  fieldValues,
  actionLogs,
  user,
} from "@/lib/db/schema";
import { createTenant } from "@/lib/dal/tenants";
import { createHolderType } from "@/lib/dal/holder-types";
import { createHolder } from "@/lib/dal/holders";
import {
  archiveHolder,
  archiveHolderType,
  purgeExpiredArchivedRecords,
} from "@/lib/server/lifecycle";
import { GET as purgeEndpoint } from "@/app/api/cron/purge-archived/route";
import type { PurgeResult } from "../purge";
import type { LifecycleActor } from "../holders";

const PREFIX = "__test_purgeret_";
const USER_ID = `${PREFIX}user`;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function daysAgo(n: number): Date {
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000);
}

function actorFor(tenantId: string): LifecycleActor {
  return { userId: USER_ID, tenantId };
}

/** Create a tenant with an explicit retention window. */
async function makeTenant(name: string, retentionDays: number) {
  const tenant = await createTenant({ name: `${PREFIX}${name}` });
  await db
    .update(tenants)
    .set({ archiveRetentionDays: retentionDays })
    .where(eq(tenants.id, tenant.id));
  return tenant;
}

/** Create a holder type with a single text field. */
async function makeType(tenantId: string, name: string) {
  return createHolderType(tenantId, {
    name: `${PREFIX}${name}`,
    fieldDefinitions: [{ name: "note", label: "Note", fieldType: "text" }],
  });
}

/** Create a holder carrying one field value (proves the value cascade). */
async function makeHolder(tenantId: string, typeId: string, code: string) {
  const [fd] = await db
    .select({ id: fieldDefinitions.id })
    .from(fieldDefinitions)
    .where(eq(fieldDefinitions.holderTypeId, typeId));
  return createHolder(typeId, tenantId, `${PREFIX}${code}`, { [fd.id]: "x" });
}

/** Backdate an individually-archived holder's clock into the trash. */
async function backdateHolder(holderId: string, n: number) {
  await db.update(holders).set({ archivedAt: daysAgo(n) }).where(eq(holders.id, holderId));
}

/**
 * Backdate an archived type AND its cascaded holders to the same instant — this is
 * the production-faithful state (archiveHolderType stamps both with one `now()`).
 */
async function backdateTypeAndHolders(typeId: string, n: number) {
  const when = daysAgo(n);
  await db.update(holderTypes).set({ archivedAt: when }).where(eq(holderTypes.id, typeId));
  await db.update(holders).set({ archivedAt: when }).where(eq(holders.holderTypeId, typeId));
}

async function holderExists(id: string) {
  return (
    (await db.select({ id: holders.id }).from(holders).where(eq(holders.id, id))).length === 1
  );
}
async function typeExists(id: string) {
  return (
    (await db.select({ id: holderTypes.id }).from(holderTypes).where(eq(holderTypes.id, id)))
      .length === 1
  );
}
async function countFieldValues(holderId: string) {
  return (
    await db
      .select({ holderId: fieldValues.holderId })
      .from(fieldValues)
      .where(eq(fieldValues.holderId, holderId))
  ).length;
}
async function countActionLogs(holderId: string) {
  return (
    await db
      .select({ holderId: actionLogs.holderId })
      .from(actionLogs)
      .where(eq(actionLogs.holderId, holderId))
  ).length;
}

/** Pull one tenant's line out of a purge summary. */
function summaryFor(result: PurgeResult, tenantId: string) {
  return result.tenants.find((t) => t.tenantId === tenantId);
}

// ─── Lifecycle ────────────────────────────────────────────────────────────────

beforeAll(async () => {
  await db
    .insert(user)
    .values({
      id: USER_ID,
      name: "Purge Retention Test",
      email: `${PREFIX}user@example.com`,
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoNothing();
});

afterEach(async () => {
  // Wipe all rows created by this suite (cascades clear holders/types/logs).
  await db.delete(tenants).where(like(tenants.name, `${PREFIX}%`));
});

afterAll(async () => {
  await db.delete(tenants).where(like(tenants.name, `${PREFIX}%`));
  await db.delete(user).where(eq(user.id, USER_ID));
});

// ─── 1. Per-tenant retention + isolation ──────────────────────────────────────

describe("purgeExpiredArchivedRecords — retention & isolation", () => {
  it("purges only rows past their own tenant's retention, isolating tenants", async () => {
    // Tenant A keeps trash 10 days, tenant B keeps it 30.
    const tenantA = await makeTenant("A", 10);
    const tenantB = await makeTenant("B", 30);

    // Same archive age (20 days) in both tenants.
    const typeA = await makeType(tenantA.id, "TA");
    const overdueA = await makeHolder(tenantA.id, typeA.id, "A-overdue");
    await archiveHolder(overdueA.id, actorFor(tenantA.id));
    await backdateHolder(overdueA.id, 20); // 20 > 10 → purge

    const freshA = await makeHolder(tenantA.id, typeA.id, "A-fresh");
    await archiveHolder(freshA.id, actorFor(tenantA.id));
    await backdateHolder(freshA.id, 3); // 3 < 10 → keep

    const typeB = await makeType(tenantB.id, "TB");
    const survivorB = await makeHolder(tenantB.id, typeB.id, "B-survivor");
    await archiveHolder(survivorB.id, actorFor(tenantB.id));
    await backdateHolder(survivorB.id, 20); // 20 < 30 → keep

    const result = await purgeExpiredArchivedRecords();

    expect(await holderExists(overdueA.id)).toBe(false); // A's overdue holder gone
    expect(await holderExists(freshA.id)).toBe(true); // A's in-window holder kept
    expect(await holderExists(survivorB.id)).toBe(true); // B's 20-day holder kept (30-day window)

    expect(summaryFor(result, tenantA.id)?.deletedHolders).toBe(1);
    expect(summaryFor(result, tenantB.id)).toBeUndefined(); // nothing purged for B
  });

  it("never touches a live (non-archived) holder even if old", async () => {
    const tenant = await makeTenant("Live", 1);
    const type = await makeType(tenant.id, "T");
    const live = await makeHolder(tenant.id, type.id, "live"); // active, no archived_at

    await purgeExpiredArchivedRecords();

    expect(await holderExists(live.id)).toBe(true);
  });
});

// ─── 2. Cascade from an expired archived type ─────────────────────────────────

describe("purgeExpiredArchivedRecords — cascade", () => {
  it("deletes an expired archived type and cascades holders, values + audit logs", async () => {
    const tenant = await makeTenant("Cascade", 30);
    const type = await makeType(tenant.id, "T");
    const a = await makeHolder(tenant.id, type.id, "A");
    const b = await makeHolder(tenant.id, type.id, "B");

    await archiveHolderType(type.id, actorFor(tenant.id)); // cascades both + writes logs
    await backdateTypeAndHolders(type.id, 45); // 45 > 30 → purge the whole type

    expect(await countFieldValues(a.id)).toBe(1);
    expect(await countActionLogs(a.id)).toBeGreaterThan(0);

    const result = await purgeExpiredArchivedRecords();

    expect(await typeExists(type.id)).toBe(false);
    expect(await holderExists(a.id)).toBe(false);
    expect(await holderExists(b.id)).toBe(false);
    expect(await countFieldValues(a.id)).toBe(0);
    expect(await countActionLogs(a.id)).toBe(0);

    const line = summaryFor(result, tenant.id);
    expect(line?.deletedHolderTypes).toBe(1);
    expect(line?.deletedHolders).toBe(2); // both cascaded holders counted
  });

  it("keeps an archived type still within its window", async () => {
    const tenant = await makeTenant("Kept", 30);
    const type = await makeType(tenant.id, "T");
    const holder = await makeHolder(tenant.id, type.id, "C");

    await archiveHolderType(type.id, actorFor(tenant.id));
    await backdateTypeAndHolders(type.id, 10); // 10 < 30 → keep

    const result = await purgeExpiredArchivedRecords();

    expect(await typeExists(type.id)).toBe(true);
    expect(await holderExists(holder.id)).toBe(true);
    expect(summaryFor(result, tenant.id)).toBeUndefined();
  });
});

// ─── 3. Idempotence ───────────────────────────────────────────────────────────

describe("purgeExpiredArchivedRecords — idempotence", () => {
  it("purges nothing on a second run", async () => {
    const tenant = await makeTenant("Idem", 5);
    const type = await makeType(tenant.id, "T");
    const holder = await makeHolder(tenant.id, type.id, "C");
    await archiveHolder(holder.id, actorFor(tenant.id));
    await backdateHolder(holder.id, 30);

    const first = await purgeExpiredArchivedRecords();
    expect(summaryFor(first, tenant.id)?.deletedHolders).toBe(1);

    const second = await purgeExpiredArchivedRecords();
    expect(summaryFor(second, tenant.id)).toBeUndefined();
    expect(await holderExists(holder.id)).toBe(false);
  });
});

// ─── 4. Cron endpoint ─────────────────────────────────────────────────────────

describe("GET /api/cron/purge-archived", () => {
  function request(authHeader?: string) {
    return new NextRequest("http://localhost/api/cron/purge-archived", {
      headers: authHeader ? { authorization: authHeader } : {},
    });
  }

  it("returns 401 without an Authorization header", async () => {
    const res = await purgeEndpoint(request());
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  it("returns 401 with a wrong secret", async () => {
    const res = await purgeEndpoint(request("Bearer wrong-secret"));
    expect(res.status).toBe(401);
  });

  it("returns 200 + summary and runs the purge with the right secret", async () => {
    const tenant = await makeTenant("Endpoint", 7);
    const type = await makeType(tenant.id, "T");
    const holder = await makeHolder(tenant.id, type.id, "C");
    await archiveHolder(holder.id, actorFor(tenant.id));
    await backdateHolder(holder.id, 30); // overdue → must be purged by the call

    const res = await purgeEndpoint(request(`Bearer ${CRON_SECRET}`));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(typeof body.data.deletedHolders).toBe("number");
    expect(typeof body.data.deletedHolderTypes).toBe("number");
    expect(await holderExists(holder.id)).toBe(false); // the endpoint really purged it
  });
});
