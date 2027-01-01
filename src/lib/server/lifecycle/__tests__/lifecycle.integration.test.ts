/**
 * Integration tests for the holder / holder type lifecycle.
 *
 * These run against the dedicated `acs_test` Postgres (wired by
 * `src/test/setup-integration.ts`) because the
 * behaviour under test lives in SQL: the cascade CTE, the CHECK constraints and
 * the trash metadata. Mocking the database would test nothing real.
 *
 * Covered:
 *  1. Every holder transition, including expired behaving as inactive.
 *  2. Invalid transitions.
 *  3. Holder type archive cascade + selective restore via archived_via_type_id.
 *  4. Restoring a holder whose type is still archived is blocked.
 *  5. getEffectiveRetentionDays.
 *  6. Management lists exclude archived and keep inactive.
 *  7. The scan lookup path still sees archived holders (phase 2 must deny them
 *     explicitly, not lose them).
 *  8. Audit rows are written for every transition, including the cascade.
 *
 * WARNING: creates and deletes real data, prefixed `__test_lifecycle_`.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";

import { eq, and, like, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { tenants, holderTypes, holders, actionLogs, user } from "@/lib/db/schema";
import { createTenant } from "@/lib/dal/tenants";
import { createHolderType, listHolderTypes } from "@/lib/dal/holder-types";
import { createHolder, listHolders, searchHolders, getHolderByCode } from "@/lib/dal/holders";
import { ValidationError, ForbiddenOperationError } from "@/lib/dal/errors";
import type { Tenant, HolderType, Holder } from "@/lib/dal/types";

import {
  activateHolder,
  deactivateHolder,
  archiveHolder,
  restoreHolder,
} from "../holders";
import {
  activateHolderType,
  deactivateHolderType,
  archiveHolderType,
  restoreHolderType,
} from "../holder-types";
import { getEffectiveRetentionDays } from "../retention";
import type { LifecycleActor } from "../holders";

const PREFIX = "__test_lifecycle_";
const USER_ID = `${PREFIX}user`;

let tenant: Tenant;
let holderType: HolderType;
let actor: LifecycleActor;

/** Re-read a holder straight from the DB. */
async function readHolder(id: string): Promise<Holder> {
  const [row] = await db.select().from(holders).where(eq(holders.id, id)).limit(1);
  return row;
}

/** Lifecycle audit rows for a holder. */
async function lifecycleLogs(holderId: string) {
  return db
    .select()
    .from(actionLogs)
    .where(
      and(eq(actionLogs.holderId, holderId), eq(actionLogs.logType, "lifecycle")),
    );
}

/** Create a holder and force it into a given status directly (bypassing the service). */
async function makeHolder(code: string, status: Holder["status"] = "active") {
  const holder = await createHolder(holderType.id, tenant.id, `${PREFIX}${code}`, {});
  if (status !== "active") {
    await db.update(holders).set({ status }).where(eq(holders.id, holder.id));
  }
  return readHolder(holder.id);
}

beforeAll(async () => {
  await db
    .insert(user)
    .values({
      id: USER_ID,
      name: "Lifecycle Test",
      email: `${PREFIX}user@example.com`,
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoNothing();

  tenant = await createTenant({ name: `${PREFIX}Tenant` });
  actor = { userId: USER_ID, tenantId: tenant.id };
  holderType = await createHolderType(tenant.id, { name: `${PREFIX}Type` });
});

afterEachCleanup();
function afterEachCleanup() {
  beforeEach(async () => {
    // Each test starts from a clean slate of holders, and an active type.
    await db.delete(holders).where(eq(holders.tenantId, tenant.id));
    await db
      .update(holderTypes)
      .set({
        status: "active",
        archivedAt: null,
        archivedBy: null,
        statusBeforeArchive: null,
      })
      .where(eq(holderTypes.id, holderType.id));
  });
}

afterAll(async () => {
  await db.delete(tenants).where(like(tenants.name, `${PREFIX}%`));
  await db.delete(user).where(eq(user.id, USER_ID));
});

// ─── 1 + 2. Holder transitions ─────────────────────────────────────────────────

describe("holder transitions", () => {
  it("deactivates an active holder", async () => {
    const c = await makeHolder("C1", "active");
    const out = await deactivateHolder(c.id, actor);
    expect(out.status).toBe("inactive");
    expect(out.archivedAt).toBeNull();
  });

  it("activates an inactive holder", async () => {
    const c = await makeHolder("C2", "inactive");
    expect((await activateHolder(c.id, actor)).status).toBe("active");
  });

  it("activates an expired holder — expired behaves as inactive", async () => {
    const c = await makeHolder("C3", "expired");
    expect((await activateHolder(c.id, actor)).status).toBe("active");
  });

  it("archives an active holder and records the trash metadata", async () => {
    const c = await makeHolder("C4", "active");
    const out = await archiveHolder(c.id, actor);

    expect(out.status).toBe("archived");
    expect(out.statusBeforeArchive).toBe("active");
    expect(out.archivedBy).toBe(USER_ID);
    expect(out.archivedAt).toBeInstanceOf(Date);
    // Archived on its own — a type restore must not revive it.
    expect(out.archivedViaTypeId).toBeNull();
  });

  it("archives an expired holder, preserving expired as the restore target", async () => {
    const c = await makeHolder("C5", "expired");
    const archived = await archiveHolder(c.id, actor);
    expect(archived.statusBeforeArchive).toBe("expired");

    const restored = await restoreHolder(c.id, actor);
    expect(restored.status).toBe("expired");
    expect(restored.archivedAt).toBeNull();
    expect(restored.statusBeforeArchive).toBeNull();
  });

  it("restores an archived holder to its previous status", async () => {
    const c = await makeHolder("C6", "inactive");
    await archiveHolder(c.id, actor);
    expect((await restoreHolder(c.id, actor)).status).toBe("inactive");
  });

  it("rejects archiving an already archived holder", async () => {
    const c = await makeHolder("C7", "active");
    await archiveHolder(c.id, actor);
    await expect(archiveHolder(c.id, actor)).rejects.toThrow(ValidationError);
  });

  it("rejects activating an already active holder", async () => {
    const c = await makeHolder("C8", "active");
    await expect(activateHolder(c.id, actor)).rejects.toThrow(ValidationError);
  });

  it("rejects deactivating an already inactive holder", async () => {
    const c = await makeHolder("C9", "inactive");
    await expect(deactivateHolder(c.id, actor)).rejects.toThrow(ValidationError);
  });

  it("rejects restoring a holder that is not archived", async () => {
    const c = await makeHolder("C10", "active");
    await expect(restoreHolder(c.id, actor)).rejects.toThrow(ValidationError);
  });

  it("refuses to touch a holder from another tenant", async () => {
    const other = await createTenant({ name: `${PREFIX}Other` });
    const c = await makeHolder("C11", "active");
    await expect(
      archiveHolder(c.id, { userId: USER_ID, tenantId: other.id }),
      // NotFoundError's message is Spanish ("Holder no encontrado: …").
    ).rejects.toThrow(/no encontrado/i);
  });
});

// ─── 3. Holder type cascade ────────────────────────────────────────────────────

describe("holder type archive cascade", () => {
  it("archives the type and all its live holders in one go", async () => {
    const a = await makeHolder("T1", "active");
    const b = await makeHolder("T2", "inactive");
    const c = await makeHolder("T3", "expired");

    const res = await archiveHolderType(holderType.id, actor);

    expect(res.holderType.status).toBe("archived");
    expect(res.affectedHolders).toBe(3);

    for (const [holder, before] of [
      [a, "active"],
      [b, "inactive"],
      [c, "expired"],
    ] as const) {
      const row = await readHolder(holder.id);
      expect(row.status).toBe("archived");
      expect(row.statusBeforeArchive).toBe(before);
      expect(row.archivedViaTypeId).toBe(holderType.id);
    }
  });

  it("does not overwrite the pre-archive status of already-archived holders", async () => {
    const individually = await makeHolder("T4", "inactive");
    await archiveHolder(individually.id, actor); // statusBeforeArchive = inactive
    const live = await makeHolder("T5", "active");

    const res = await archiveHolderType(holderType.id, actor);

    // Only the live holder was cascaded.
    expect(res.affectedHolders).toBe(1);

    const untouched = await readHolder(individually.id);
    expect(untouched.statusBeforeArchive).toBe("inactive");
    expect(untouched.archivedViaTypeId).toBeNull();

    const cascaded = await readHolder(live.id);
    expect(cascaded.archivedViaTypeId).toBe(holderType.id);
  });

  it("restores only the cascade, leaving individually-archived holders in the trash", async () => {
    const individually = await makeHolder("T6", "active");
    await archiveHolder(individually.id, actor);
    const cascaded = await makeHolder("T7", "inactive");

    await archiveHolderType(holderType.id, actor);
    const res = await restoreHolderType(holderType.id, actor);

    expect(res.holderType.status).toBe("active");
    expect(res.affectedHolders).toBe(1);

    // The cascaded holder came back to exactly its pre-archive status.
    const revived = await readHolder(cascaded.id);
    expect(revived.status).toBe("inactive");
    expect(revived.archivedViaTypeId).toBeNull();
    expect(revived.archivedAt).toBeNull();

    // The one archived on purpose stays in the trash.
    const stillArchived = await readHolder(individually.id);
    expect(stillArchived.status).toBe("archived");
  });

  it("restores an inactive type back to inactive, not active", async () => {
    await deactivateHolderType(holderType.id, actor);
    await archiveHolderType(holderType.id, actor);

    const res = await restoreHolderType(holderType.id, actor);
    expect(res.holderType.status).toBe("inactive");
  });

  it("rejects archiving an already archived type", async () => {
    await archiveHolderType(holderType.id, actor);
    await expect(archiveHolderType(holderType.id, actor)).rejects.toThrow(
      ValidationError,
    );
  });

  it("rejects restoring a type that is not archived", async () => {
    await expect(restoreHolderType(holderType.id, actor)).rejects.toThrow(
      ValidationError,
    );
  });

  it("activate/deactivate on a type never touches its holders", async () => {
    const c = await makeHolder("T8", "active");
    await deactivateHolderType(holderType.id, actor);
    expect((await readHolder(c.id)).status).toBe("active");
    await activateHolderType(holderType.id, actor);
    expect((await readHolder(c.id)).status).toBe("active");
  });
});

// ─── 4. Restore blocked by archived type ─────────────────────────────────────

describe("restoring a holder whose type is archived", () => {
  it("is blocked with an actionable error", async () => {
    const c = await makeHolder("B1", "active");
    await archiveHolder(c.id, actor); // archived individually
    await archiveHolderType(holderType.id, actor); // type goes to the trash too

    await expect(restoreHolder(c.id, actor)).rejects.toThrow(
      ForbiddenOperationError,
    );
    await expect(restoreHolder(c.id, actor)).rejects.toThrow(
      /Restore the holder type first/,
    );

    // And it really did not move.
    expect((await readHolder(c.id)).status).toBe("archived");
  });

  it("is allowed once the type is restored", async () => {
    const c = await makeHolder("B2", "active");
    await archiveHolder(c.id, actor);
    await archiveHolderType(holderType.id, actor);
    await restoreHolderType(holderType.id, actor);

    expect((await restoreHolder(c.id, actor)).status).toBe("active");
  });

  it("is allowed when the type is merely inactive — inactive is not the trash", async () => {
    const c = await makeHolder("B3", "active");
    await archiveHolder(c.id, actor);
    await deactivateHolderType(holderType.id, actor);

    expect((await restoreHolder(c.id, actor)).status).toBe("active");
  });
});

// ─── 5. Retention ────────────────────────────────────────────────────────────

describe("getEffectiveRetentionDays", () => {
  it("defaults to 30 for a new tenant", async () => {
    expect(await getEffectiveRetentionDays(tenant.id)).toBe(30);
  });

  it("returns the tenant's configured override", async () => {
    await db
      .update(tenants)
      .set({ archiveRetentionDays: 7 })
      .where(eq(tenants.id, tenant.id));
    expect(await getEffectiveRetentionDays(tenant.id)).toBe(7);

    await db
      .update(tenants)
      .set({ archiveRetentionDays: 30 })
      .where(eq(tenants.id, tenant.id));
  });

  it("is per tenant — one tenant's value does not leak into another", async () => {
    const other = await createTenant({ name: `${PREFIX}Retention` });
    await db
      .update(tenants)
      .set({ archiveRetentionDays: 365 })
      .where(eq(tenants.id, other.id));

    expect(await getEffectiveRetentionDays(other.id)).toBe(365);
    expect(await getEffectiveRetentionDays(tenant.id)).toBe(30);
  });
});

// ─── 6 + 7. Query scoping ────────────────────────────────────────────────────

describe("management lists exclude archived, keep inactive", () => {
  it("listHolders hides archived and shows inactive + expired", async () => {
    const active = await makeHolder("L1", "active");
    const inactive = await makeHolder("L2", "inactive");
    const expired = await makeHolder("L3", "expired");
    const archived = await makeHolder("L4", "active");
    await archiveHolder(archived.id, actor);

    const res = await listHolders(holderType.id, tenant.id);
    const ids = res.data.map((c) => c.id);

    expect(ids).toContain(active.id);
    expect(ids).toContain(inactive.id);
    expect(ids).toContain(expired.id);
    expect(ids).not.toContain(archived.id);
    expect(res.total).toBe(3);
  });

  it("searchHolders hides archived and shows inactive", async () => {
    const inactive = await makeHolder("S1", "inactive");
    const archived = await makeHolder("S2", "active");
    await archiveHolder(archived.id, actor);

    const res = await searchHolders([holderType.id], tenant.id, {});
    const ids = res.data.map((c) => c.id);

    expect(ids).toContain(inactive.id);
    expect(ids).not.toContain(archived.id);
  });

  it("listHolderTypes hides archived types and shows inactive ones", async () => {
    await deactivateHolderType(holderType.id, actor);
    expect((await listHolderTypes(tenant.id)).map((t) => t.id)).toContain(
      holderType.id,
    );

    await archiveHolderType(holderType.id, actor);
    expect((await listHolderTypes(tenant.id)).map((t) => t.id)).not.toContain(
      holderType.id,
    );
  });
});

describe("the scan lookup path is untouched", () => {
  // Phase 2 must DENY an archived holder explicitly (red, no override). If the
  // lookup silently filtered archived rows out, the holder would read as "not
  // found" and that denial could never be shown.
  it("getHolderByCode still returns an archived holder", async () => {
    const c = await makeHolder("SCAN1", "active");
    await archiveHolder(c.id, actor);

    const found = await getHolderByCode(`${PREFIX}SCAN1`, tenant.id);
    expect(found.id).toBe(c.id);
    expect(found.status).toBe("archived");
  });

  it("getHolderByCode still returns inactive and expired holders", async () => {
    await makeHolder("SCAN2", "inactive");
    await makeHolder("SCAN3", "expired");

    expect((await getHolderByCode(`${PREFIX}SCAN2`, tenant.id)).status).toBe(
      "inactive",
    );
    expect((await getHolderByCode(`${PREFIX}SCAN3`, tenant.id)).status).toBe(
      "expired",
    );
  });
});

// ─── 8. Audit ────────────────────────────────────────────────────────────────

describe("audit", () => {
  it("logs each direct transition with from/to and the actor", async () => {
    const c = await makeHolder("A1", "active");
    await deactivateHolder(c.id, actor);
    await activateHolder(c.id, actor);
    await archiveHolder(c.id, actor);
    await restoreHolder(c.id, actor);

    const logs = await lifecycleLogs(c.id);
    expect(logs).toHaveLength(4);

    const meta = logs.map((l) => l.metadata as Record<string, unknown>);
    expect(meta).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ transition: "deactivate", from: "active", to: "inactive" }),
        expect.objectContaining({ transition: "activate", from: "inactive", to: "active" }),
        expect.objectContaining({ transition: "archive", from: "active", to: "archived" }),
        expect.objectContaining({ transition: "restore", from: "archived", to: "active" }),
      ]),
    );
    expect(logs.every((l) => l.executedBy === USER_ID)).toBe(true);
    expect(logs.every((l) => l.tenantId === tenant.id)).toBe(true);
  });

  it("logs one row per cascaded holder, tagged with the originating type", async () => {
    const a = await makeHolder("A2", "active");
    const b = await makeHolder("A3", "inactive");

    await archiveHolderType(holderType.id, actor);

    for (const [holder, from] of [
      [a, "active"],
      [b, "inactive"],
    ] as const) {
      const logs = await lifecycleLogs(holder.id);
      expect(logs).toHaveLength(1);
      expect(logs[0].metadata).toMatchObject({
        transition: "archive",
        from,
        to: "archived",
        cascaded_from_card_type_id: holderType.id,
      });
    }
  });

  it("logs the cascade on restore too", async () => {
    const c = await makeHolder("A4", "inactive");
    await archiveHolderType(holderType.id, actor);
    await restoreHolderType(holderType.id, actor);

    const logs = await lifecycleLogs(c.id);
    expect(logs).toHaveLength(2);
    expect(logs.map((l) => (l.metadata as Record<string, unknown>).transition).sort()).toEqual(
      ["archive", "restore"],
    );
    const restoreLog = logs.find(
      (l) => (l.metadata as Record<string, unknown>).transition === "restore",
    )!;
    expect(restoreLog.metadata).toMatchObject({
      from: "archived",
      to: "inactive",
      cascaded_from_card_type_id: holderType.id,
    });
  });

  it("does not leak lifecycle rows into scan/action queries", async () => {
    const c = await makeHolder("A5", "active");
    await archiveHolder(c.id, actor);

    const nonLifecycle = await db
      .select()
      .from(actionLogs)
      .where(
        and(
          eq(actionLogs.holderId, c.id),
          inArray(actionLogs.logType, ["scan", "action"]),
        ),
      );
    expect(nonLifecycle).toHaveLength(0);
  });
});
