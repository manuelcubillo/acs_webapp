/**
 * `ensureHolderSnapshot` against a real Postgres.
 *
 * The deduplication rule and the chain it maintains are properties of one SQL
 * statement, so they can only be verified here — a mocked DB would just be
 * restating the query back to itself.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { asc, eq, like } from "drizzle-orm";
import { db } from "@/lib/db";
import { tenants, holders, holderSnapshots } from "@/lib/db/schema";
import { createTenant, deleteTenant } from "@/lib/dal/tenants";
import { createHolderType } from "@/lib/dal/holder-types";
import { addFieldDefinition } from "@/lib/dal/field-definitions";
import { createHolder } from "@/lib/dal/holders";
import { NotFoundError } from "@/lib/dal/errors";
import { ensureHolderSnapshot } from "../ensure-snapshot";
import { buildHolderSnapshotPayload, type HolderSnapshotPayload } from "../payload";
import { loadHolderSnapshotSource } from "../source";
import type { Tenant, HolderType, HolderWithFields, FieldDefinition } from "@/lib/dal/types";

// Disjoint from every other test file's prefix — the integration project shares
// one database and each file cleans up by prefix.
const PREFIX = "__test_snapshot_";

let tenant: Tenant;
let holderType: HolderType;
let nameField: FieldDefinition;
let holder: HolderWithFields;

beforeAll(async () => {
  tenant = await createTenant({ name: `${PREFIX}T` });
  holderType = await createHolderType(tenant.id, { name: `${PREFIX}Residente` });
  nameField = await addFieldDefinition(holderType.id, {
    name: "nombre",
    label: "Nombre",
    fieldType: "text",
    isRequired: false,
  });
  holder = await createHolder(holderType.id, tenant.id, `${PREFIX}S001`, {
    [nameField.id]: "Ada",
  });

  // `createHolder` now takes a V0 of its own. Strip it, so this file exercises
  // the case that has no other coverage: a holder that PREDATES migration 0022
  // and must bootstrap lazily on its first scan or edit. That is what every
  // existing holder in every existing tenant looks like on the day this ships.
  await db.update(holders).set({ currentSnapshotId: null }).where(eq(holders.id, holder.id));
  await db.delete(holderSnapshots).where(eq(holderSnapshots.holderId, holder.id));
});

afterAll(async () => {
  if (tenant) await deleteTenant(tenant.id);
  for (const t of await db.select().from(tenants).where(like(tenants.name, `${PREFIX}%`))) {
    await deleteTenant(t.id);
  }
});

/** Snapshots of a holder, oldest first. */
async function snapshotsOf(holderId: string) {
  return db
    .select()
    .from(holderSnapshots)
    .where(eq(holderSnapshots.holderId, holderId))
    .orderBy(asc(holderSnapshots.createdAt));
}

async function currentSnapshotId(holderId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: holders.currentSnapshotId })
    .from(holders)
    .where(eq(holders.id, holderId));
  return row?.id ?? null;
}

/** The payload the holder's current state produces. */
async function payloadFor(holderId: string): Promise<HolderSnapshotPayload> {
  const source = await loadHolderSnapshotSource(tenant.id, holderId);
  if (!source) throw new Error("holder not found");
  return buildHolderSnapshotPayload(source);
}

describe("ensureHolderSnapshot", () => {
  it("bootstraps V0 for a pre-0022 holder that has never been snapshotted", async () => {
    expect(await currentSnapshotId(holder.id)).toBeNull();

    const payload = await payloadFor(holder.id);
    const first = await ensureHolderSnapshot({
      tenantId: tenant.id,
      holderId: holder.id,
      payload,
    });

    expect(first.created).toBe(true);
    expect(await currentSnapshotId(holder.id)).toBe(first.snapshotId);

    const rows = await snapshotsOf(holder.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].previousSnapshotId).toBeNull();
    expect(rows[0].tenantId).toBe(tenant.id);
  });

  it("inserts nothing and returns the same id when the payload is unchanged", async () => {
    const payload = await payloadFor(holder.id);
    const before = await currentSnapshotId(holder.id);

    const again = await ensureHolderSnapshot({
      tenantId: tenant.id,
      holderId: holder.id,
      payload,
    });

    expect(again.created).toBe(false);
    expect(again.snapshotId).toBe(before);
    expect(await snapshotsOf(holder.id)).toHaveLength(1);
  });

  it("is idempotent across repeated calls, not just the second one", async () => {
    const payload = await payloadFor(holder.id);
    for (let i = 0; i < 3; i++) {
      const r = await ensureHolderSnapshot({ tenantId: tenant.id, holderId: holder.id, payload });
      expect(r.created).toBe(false);
    }
    expect(await snapshotsOf(holder.id)).toHaveLength(1);
  });

  it("chains a changed payload onto the previous snapshot", async () => {
    const [v0] = await snapshotsOf(holder.id);

    const changed = buildHolderSnapshotPayload({
      ...(await loadHolderSnapshotSource(tenant.id, holder.id))!,
      fields: [
        {
          fieldDefinitionId: nameField.id,
          name: "nombre",
          label: "Nombre",
          type: "text",
          isSystem: false,
          value: "Grace",
        },
      ],
    });

    const second = await ensureHolderSnapshot({
      tenantId: tenant.id,
      holderId: holder.id,
      payload: changed,
    });

    expect(second.created).toBe(true);
    expect(second.snapshotId).not.toBe(v0.id);

    const rows = await snapshotsOf(holder.id);
    expect(rows).toHaveLength(2);
    expect(rows[1].id).toBe(second.snapshotId);
    expect(rows[1].previousSnapshotId).toBe(v0.id);
    expect(await currentSnapshotId(holder.id)).toBe(second.snapshotId);
  });

  it("creates a NEW snapshot when a holder returns to an earlier state", async () => {
    // Deduplication compares against the CURRENT snapshot only. Pointing back
    // at the identical older row would fork `previous_snapshot_id`, and that
    // chain is what the A2 diff walks.
    const v0Payload = await payloadFor(holder.id);
    const backToAda = buildHolderSnapshotPayload({
      ...v0Payload,
      fields: v0Payload.fields.map((f) => ({
        fieldDefinitionId: f.fieldDefinitionId,
        name: f.name,
        label: f.label,
        type: f.type,
        isSystem: f.isSystem,
        value: "Ada",
      })),
    });

    const third = await ensureHolderSnapshot({
      tenantId: tenant.id,
      holderId: holder.id,
      payload: backToAda,
    });

    expect(third.created).toBe(true);

    const rows = await snapshotsOf(holder.id);
    expect(rows).toHaveLength(3);
    // Same content as V0, but a distinct row with its own place in the chain.
    expect(rows[2].contentHash).toBe(rows[0].contentHash);
    expect(rows[2].id).not.toBe(rows[0].id);
    expect(rows[2].previousSnapshotId).toBe(rows[1].id);
  });

  it("refuses a holder belonging to another tenant", async () => {
    const other = await createTenant({ name: `${PREFIX}Other` });
    const payload = await payloadFor(holder.id);

    await expect(
      ensureHolderSnapshot({ tenantId: other.id, holderId: holder.id, payload }),
    ).rejects.toBeInstanceOf(NotFoundError);

    // And it wrote nothing.
    expect(await snapshotsOf(holder.id)).toHaveLength(3);
    await deleteTenant(other.id);
  });
});

describe("loadHolderSnapshotSource", () => {
  it("includes a field the holder has no value for, as null", async () => {
    const extra = await addFieldDefinition(holderType.id, {
      name: "saldo",
      label: "Saldo",
      fieldType: "number",
      isRequired: false,
    });

    const source = await loadHolderSnapshotSource(tenant.id, holder.id);
    const field = source!.fields.find((f) => f.fieldDefinitionId === extra.id);

    expect(field).toBeDefined();
    expect(field!.value).toBeNull();
    expect(buildHolderSnapshotPayload(source!).fields.find((f) => f.fieldDefinitionId === extra.id)!
      .value).toBeNull();
  });

  it("carries the holder code and holder type name", async () => {
    const source = await loadHolderSnapshotSource(tenant.id, holder.id);
    expect(source!.code).toBe(`${PREFIX}S001`);
    expect(source!.cardTypeName).toBe(`${PREFIX}Residente`);
  });

  it("returns null for a holder outside the tenant", async () => {
    const other = await createTenant({ name: `${PREFIX}Other2` });
    expect(await loadHolderSnapshotSource(other.id, holder.id)).toBeNull();
    await deleteTenant(other.id);
  });
});
