/**
 * Integration tests for the phase-4 hard-delete (purge) primitive.
 *
 * The whole point of these functions is the physical DELETE and its FK cascade,
 * so they must run against a real Postgres (the Dockerized `acs_test`, same
 * harness as the other lifecycle tests). Mocking would test nothing real.
 *
 * Covered:
 *  1. hardDeleteArchivedHolder removes the holder AND cascades its field values and
 *     lifecycle audit rows; refuses live rows, other tenants; is idempotent.
 *  2. hardDeleteArchivedHolderType removes the type AND cascades every holder, field
 *     definition, field value and audit row; refuses live rows / other tenants.
 *  3. hardDeleteAllArchived empties the trash (archived types + their cascade +
 *     individually-archived holders) while leaving live rows, and reports counts.
 *
 * WARNING: creates and deletes real data, prefixed `__test_purge_`.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";

import { eq, like } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  tenants,
  holderTypes,
  holders,
  fieldValues,
  fieldDefinitions,
  actionLogs,
  user,
} from "@/lib/db/schema";
import { createTenant } from "@/lib/dal/tenants";
import { createHolderType } from "@/lib/dal/holder-types";
import { createHolder } from "@/lib/dal/holders";
import { archiveHolder, archiveHolderType } from "@/lib/server/lifecycle";
import {
  hardDeleteArchivedHolder,
  hardDeleteArchivedHolderType,
  hardDeleteAllArchived,
} from "../purge";
import type { Tenant } from "@/lib/dal/types";
import type { LifecycleActor } from "../holders";

const PREFIX = "__test_purge_";
const USER_ID = `${PREFIX}user`;

let tenant: Tenant;
let actor: LifecycleActor;

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Create a holder type with a single text field, returning its id + field id. */
async function makeType(name: string) {
  const type = await createHolderType(tenant.id, {
    name: `${PREFIX}${name}`,
    fieldDefinitions: [{ name: "note", label: "Note", fieldType: "text" }],
  });
  return type;
}

/**
 * Create a holder carrying one field value (so a field_values row exists to prove
 * the cascade). The value map is keyed by field definition ID, so resolve the
 * type's "note" field first.
 */
async function makeHolder(typeId: string, code: string) {
  const [fd] = await db
    .select({ id: fieldDefinitions.id })
    .from(fieldDefinitions)
    .where(eq(fieldDefinitions.holderTypeId, typeId));
  return createHolder(typeId, tenant.id, `${PREFIX}${code}`, { [fd.id]: "x" });
}

async function countHolder(id: string) {
  return (await db.select({ id: holders.id }).from(holders).where(eq(holders.id, id)))
    .length;
}
async function countType(id: string) {
  return (
    await db.select({ id: holderTypes.id }).from(holderTypes).where(eq(holderTypes.id, id))
  ).length;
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
async function countFieldDefs(typeId: string) {
  return (
    await db
      .select({ holderTypeId: fieldDefinitions.holderTypeId })
      .from(fieldDefinitions)
      .where(eq(fieldDefinitions.holderTypeId, typeId))
  ).length;
}

// ─── Lifecycle ────────────────────────────────────────────────────────────────

beforeAll(async () => {
  await db
    .insert(user)
    .values({
      id: USER_ID,
      name: "Purge Test",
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
  // Fresh slate: deleting the types cascades their holders + schema away.
  await db.delete(holders).where(eq(holders.tenantId, tenant.id));
  await db.delete(holderTypes).where(eq(holderTypes.tenantId, tenant.id));
});

afterAll(async () => {
  await db.delete(tenants).where(like(tenants.name, `${PREFIX}%`));
  await db.delete(user).where(eq(user.id, USER_ID));
});

// ─── 1. Holder purge ────────────────────────────────────────────────────────────

describe("hardDeleteArchivedHolder", () => {
  it("deletes an archived holder and cascades its field values + audit rows", async () => {
    const type = await makeType("T");
    const holder = await makeHolder(type.id, "C1");
    await archiveHolder(holder.id, actor); // writes a lifecycle action_log row

    expect(await countFieldValues(holder.id)).toBe(1);
    expect(await countActionLogs(holder.id)).toBeGreaterThan(0);

    const removed = await hardDeleteArchivedHolder(holder.id, tenant.id);

    expect(removed).toBe(1);
    expect(await countHolder(holder.id)).toBe(0);
    expect(await countFieldValues(holder.id)).toBe(0);
    expect(await countActionLogs(holder.id)).toBe(0);
  });

  it("refuses a live (non-archived) holder and leaves it intact", async () => {
    const type = await makeType("T");
    const holder = await makeHolder(type.id, "C2"); // active, not archived

    const removed = await hardDeleteArchivedHolder(holder.id, tenant.id);

    expect(removed).toBe(0);
    expect(await countHolder(holder.id)).toBe(1);
  });

  it("refuses a holder belonging to another tenant", async () => {
    const type = await makeType("T");
    const holder = await makeHolder(type.id, "C3");
    await archiveHolder(holder.id, actor);

    const other = await createTenant({ name: `${PREFIX}Other` });
    const removed = await hardDeleteArchivedHolder(holder.id, other.id);

    expect(removed).toBe(0);
    expect(await countHolder(holder.id)).toBe(1);
  });

  it("is idempotent — a second delete removes nothing", async () => {
    const type = await makeType("T");
    const holder = await makeHolder(type.id, "C4");
    await archiveHolder(holder.id, actor);

    expect(await hardDeleteArchivedHolder(holder.id, tenant.id)).toBe(1);
    expect(await hardDeleteArchivedHolder(holder.id, tenant.id)).toBe(0);
  });
});

// ─── 2. Holder type purge ───────────────────────────────────────────────────────

describe("hardDeleteArchivedHolderType", () => {
  it("deletes an archived type and cascades holders, field defs, values + audit", async () => {
    const type = await makeType("Cascade");
    const a = await makeHolder(type.id, "A");
    const b = await makeHolder(type.id, "B");
    await archiveHolderType(type.id, actor); // cascades both holders + writes logs

    expect(await countFieldDefs(type.id)).toBe(1);
    expect(await countFieldValues(a.id)).toBe(1);
    expect(await countActionLogs(a.id)).toBeGreaterThan(0);

    const removed = await hardDeleteArchivedHolderType(type.id, tenant.id);

    expect(removed).toBe(1);
    expect(await countType(type.id)).toBe(0);
    expect(await countHolder(a.id)).toBe(0);
    expect(await countHolder(b.id)).toBe(0);
    expect(await countFieldDefs(type.id)).toBe(0);
    expect(await countFieldValues(a.id)).toBe(0);
    expect(await countActionLogs(a.id)).toBe(0);
  });

  it("refuses a live (non-archived) type and leaves its holders intact", async () => {
    const type = await makeType("Live");
    const holder = await makeHolder(type.id, "L1");

    const removed = await hardDeleteArchivedHolderType(type.id, tenant.id);

    expect(removed).toBe(0);
    expect(await countType(type.id)).toBe(1);
    expect(await countHolder(holder.id)).toBe(1);
  });

  it("refuses a type belonging to another tenant", async () => {
    const type = await makeType("Foreign");
    await archiveHolderType(type.id, actor);

    const other = await createTenant({ name: `${PREFIX}Other2` });
    const removed = await hardDeleteArchivedHolderType(type.id, other.id);

    expect(removed).toBe(0);
    expect(await countType(type.id)).toBe(1);
  });
});

// ─── 3. Empty trash ───────────────────────────────────────────────────────────

describe("hardDeleteAllArchived", () => {
  it("removes every archived type + holder, keeps live rows, and reports counts", async () => {
    // Archived type dragging two holders.
    const archivedType = await makeType("Arch");
    await makeHolder(archivedType.id, "AT1");
    await makeHolder(archivedType.id, "AT2");
    await archiveHolderType(archivedType.id, actor);

    // Live type with one individually-archived holder and one active holder.
    const liveType = await makeType("Kept");
    const individually = await makeHolder(liveType.id, "IND");
    await archiveHolder(individually.id, actor);
    const stillActive = await makeHolder(liveType.id, "ACT");

    const result = await hardDeleteAllArchived(tenant.id);

    // 1 archived type, 3 archived holders total (2 cascaded + 1 individual).
    expect(result.deletedHolderTypes).toBe(1);
    expect(result.deletedHolders).toBe(3);

    // Everything archived is gone…
    expect(await countType(archivedType.id)).toBe(0);
    expect(await countHolder(individually.id)).toBe(0);

    // …and the live type + its active holder are untouched.
    expect(await countType(liveType.id)).toBe(1);
    expect(await countHolder(stillActive.id)).toBe(1);
  });

  it("is a no-op on an empty trash", async () => {
    const type = await makeType("Empty");
    await makeHolder(type.id, "E1"); // active only, nothing archived

    const result = await hardDeleteAllArchived(tenant.id);

    expect(result).toEqual({ deletedHolderTypes: 0, deletedHolders: 0 });
    expect(await countType(type.id)).toBe(1);
  });
});
