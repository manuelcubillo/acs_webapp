/**
 * Integration tests for managing credentials: add, block, reactivate, replace.
 *
 * Real Server Actions, services and DAL against a real Postgres (`acs_test`);
 * only the session guards are mocked.
 *
 * WARNING: creates and deletes real data, prefixed `__test_mcred_`.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";

// `server-only` is a Next.js build guard with no standalone package.
vi.mock("server-only", () => ({}));

const testCtx = vi.hoisted(() => ({
  userId: "",
  tenantId: "",
  role: "admin" as "operator" | "admin",
  memberId: "__test_mcred_member",
}));

vi.mock("@/lib/api/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/auth")>();
  const { AuthorizationError } = await import("@/lib/api/errors");
  return {
    ...actual,
    requireOperator: async () => testCtx,
    requireAdmin: async () => {
      if (testCtx.role === "operator") throw new AuthorizationError("admin");
      return testCtx;
    },
  };
});

// Forces generated codes, so a collision can be provoked on purpose.
const forcedCodes = vi.hoisted((): string[] => []);
vi.mock("@/lib/card-codes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/card-codes")>();
  return {
    ...actual,
    withGeneratedCode: <T>(tryInsert: (code: string) => Promise<T | null>) =>
      forcedCodes.length > 0
        ? actual.withGeneratedCode(tryInsert, { generate: () => forcedCodes.shift()! })
        : actual.withGeneratedCode(tryInsert),
  };
});

import { and, eq, inArray, like, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { actionLogs, holders, tenants, user } from "@/lib/db/schema";
import {
  addCredentialAction,
  blockCredentialAction,
  reactivateCredentialAction,
  replaceCredentialAction,
} from "@/lib/actions/credentials";
import { executeScanWithAutoActionsAction } from "@/lib/actions/holders";
import { buildCsvFromEntries, getActionHistory } from "@/lib/dal/action-history";
import { getActivityFeed } from "@/lib/dal/activity-feed";
import {
  getPrintableCredential,
  getScanCredentialStatus,
  listHolderCredentials,
} from "@/lib/dal/credentials";
import { createHolderType } from "@/lib/dal/holder-types";
import { createHolder, searchHolders, updateHolderCode } from "@/lib/dal/holders";
import { createTenant } from "@/lib/dal/tenants";
import type { HolderType, Tenant } from "@/lib/dal/types";
import { HISTORY_LOG_TYPES } from "@/lib/history/log-types";
import { archiveHolder } from "@/lib/server/lifecycle";
import { CREDENTIAL_MANAGEMENT_MESSAGES } from "@/lib/validation/messages";

const PREFIX = "__test_mcred_";
const USER_ID = `${PREFIX}user`;
const code = (suffix: string) => `${PREFIX}${suffix}`;

let tenant: Tenant;
let otherTenant: Tenant;
let holderType: HolderType;
let otherType: HolderType;

const makeHolder = (suffix: string, type = holderType, owner = tenant) =>
  createHolder(type.id, owner.id, code(suffix), {});

const cardsOf = (holderId: string) => listHolderCredentials(holderId, tenant.id);

const auditOf = (holderId: string) =>
  db
    .select()
    .from(actionLogs)
    .where(and(eq(actionLogs.holderId, holderId), eq(actionLogs.logType, "credential")))
    .orderBy(actionLogs.executedAt);

/** Outcome of an operational scan, or null when nothing was found. */
async function scan(identifier: string) {
  const res = await executeScanWithAutoActionsAction(identifier);
  return res.success ? res.data : null;
}

beforeAll(async () => {
  await db
    .insert(user)
    .values({
      id: USER_ID,
      name: "Manage Test",
      email: `${PREFIX}user@example.com`,
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoNothing();
  tenant = await createTenant({ name: `${PREFIX}Tenant` });
  otherTenant = await createTenant({ name: `${PREFIX}Other` });
  testCtx.userId = USER_ID;
  testCtx.tenantId = tenant.id;
  holderType = await createHolderType(tenant.id, { name: `${PREFIX}Type` });
  otherType = await createHolderType(otherTenant.id, { name: `${PREFIX}Type` });
});

beforeEach(async () => {
  forcedCodes.length = 0;
  testCtx.role = "admin";
  await db.delete(holders).where(inArray(holders.tenantId, [tenant.id, otherTenant.id]));
});

afterAll(async () => {
  await db.delete(tenants).where(like(tenants.name, `${PREFIX}%`));
  await db.delete(user).where(eq(user.id, USER_ID));
});

// ─── Add ─────────────────────────────────────────────────────────────────────

describe("adding a card", () => {
  it("opens with the new card as well as the old one, and records who did it", async () => {
    const holder = await makeHolder("A1");

    // The stray spaces are what a hand-typed code may carry.
    const res = await addCredentialAction({
      holderCode: code("A1"),
      identifier: `  ${code("A1-second")} `,
    });

    expect(res).toEqual({ success: true, data: { identifier: code("A1-second") } });
    expect((await scan(code("A1-second")))?.holder.id).toBe(holder.id);
    expect((await scan(code("A1")))?.holder.id).toBe(holder.id);
    const [log] = await auditOf(holder.id);
    expect(log).toMatchObject({
      executedBy: USER_ID,
      metadata: { event: "added", identifier: code("A1-second") },
    });
    expect(log.credentialId).not.toBeNull();
  });

  it("refuses a code in use, even by a blocked card or as another holder's number", async () => {
    const holder = await makeHolder("A2");
    await makeHolder("A2-other");
    await replaceCredentialAction({
      identifier: code("A2-other"),
      newIdentifier: code("A2-other-new"),
      reason: "Perdido",
    });
    // A holder whose number is no longer carried by any credential.
    await makeHolder("A2-third");
    await db.execute(sql`
      UPDATE credentials SET identifier = ${code("A2-third-card")}
      WHERE identifier = ${code("A2-third")}
    `);

    for (const taken of ["A2", "A2-other", "A2-other-new", "A2-third"]) {
      expect(
        await addCredentialAction({ holderCode: code("A2"), identifier: code(taken) }),
      ).toMatchObject({ success: false, code: "DUPLICATE_CODE" });
    }
    expect(await cardsOf(holder.id)).toHaveLength(1);
    expect(await auditOf(holder.id)).toHaveLength(0);
  });

  it("generates a free code when none is given", async () => {
    await makeHolder("A3");
    await makeHolder("A3-taken");
    forcedCodes.push(code("A3-taken"), code("A3-free"));

    expect(
      await addCredentialAction({ holderCode: code("A3"), identifier: null }),
    ).toEqual({ success: true, data: { identifier: code("A3-free") } });
  });

  it("rejects an empty code instead of generating one", async () => {
    await makeHolder("A4");
    expect(
      await addCredentialAction({ holderCode: code("A4"), identifier: "   " }),
    ).toMatchObject({ success: false, code: "VALIDATION_ERROR" });
  });
});

// ─── Block and reactivate ────────────────────────────────────────────────────

describe("blocking and reactivating", () => {
  it("stops the card at the door, and lets it back in", async () => {
    const holder = await makeHolder("B1");

    await blockCredentialAction({ identifier: code("B1"), reason: "Perdido" });

    expect((await scan(code("B1")))?.credentialGate.outcome).toBe("denied_blocked");
    expect(await getPrintableCredential(holder.id, tenant.id)).toBeNull();
    expect(await cardsOf(holder.id)).toMatchObject([
      { status: "blocked", blockReason: "Perdido", blockedByName: "Manage Test" },
    ]);

    await reactivateCredentialAction({ identifier: code("B1") });

    expect((await scan(code("B1")))?.credentialGate.outcome).toBe("allowed");
    expect(await cardsOf(holder.id)).toMatchObject([
      { status: "active", blockReason: null, blockedAt: null, blockedByName: null },
    ]);
    expect((await auditOf(holder.id)).map((l) => l.metadata)).toEqual([
      { event: "blocked", identifier: code("B1"), reason: "Perdido" },
      { event: "reactivated", identifier: code("B1") },
    ]);
  });

  it("needs a reason", async () => {
    const holder = await makeHolder("B2");
    expect(
      await blockCredentialAction({ identifier: code("B2"), reason: " " }),
    ).toMatchObject({ success: false, code: "VALIDATION_ERROR" });
    expect(await cardsOf(holder.id)).toMatchObject([{ status: "active" }]);
  });

  it("refuses to block twice or to reactivate an active card", async () => {
    const holder = await makeHolder("B3");
    expect(await reactivateCredentialAction({ identifier: code("B3") })).toMatchObject({
      success: false,
      error: CREDENTIAL_MANAGEMENT_MESSAGES.alreadyActive,
    });
    await blockCredentialAction({ identifier: code("B3"), reason: "Perdido" });
    expect(
      await blockCredentialAction({ identifier: code("B3"), reason: "Robado" }),
    ).toMatchObject({ success: false, error: CREDENTIAL_MANAGEMENT_MESSAGES.alreadyBlocked });
    expect(await auditOf(holder.id)).toHaveLength(1);
  });

  it("does not take a management row for the scan being resumed", async () => {
    const holder = await makeHolder("B4");
    await addCredentialAction({ holderCode: code("B4"), identifier: code("B4-second") });
    const [log] = await auditOf(holder.id);
    expect(await getScanCredentialStatus(log.id, holder.id, tenant.id)).toBeNull();
  });
});

// ─── Replace ─────────────────────────────────────────────────────────────────

describe("replacing a card", () => {
  it("blocks the old one and opens with the new one, keeping the holder's number", async () => {
    const holder = await makeHolder("R1");

    const res = await replaceCredentialAction({
      identifier: code("R1"),
      newIdentifier: code("R1-new"),
      reason: "Deteriorado",
    });

    expect(res).toEqual({ success: true, data: { identifier: code("R1-new") } });
    expect((await scan(code("R1")))?.credentialGate.outcome).toBe("denied_blocked");
    const opened = await scan(code("R1-new"));
    expect(opened?.credentialGate.outcome).toBe("allowed");
    expect(opened?.holder).toMatchObject({ id: holder.id, code: code("R1") });
    expect((await getPrintableCredential(holder.id, tenant.id))?.identifier).toBe(
      code("R1-new"),
    );
    expect((await auditOf(holder.id)).map((l) => l.metadata)).toEqual([
      {
        event: "replaced",
        identifier: code("R1-new"),
        previousIdentifier: code("R1"),
        reason: "Deteriorado",
      },
    ]);
  });

  it("changes nothing when the new code is taken", async () => {
    const holder = await makeHolder("R2");
    await makeHolder("R2-other");

    expect(
      await replaceCredentialAction({
        identifier: code("R2"),
        newIdentifier: code("R2-other"),
        reason: "Perdido",
      }),
    ).toMatchObject({ success: false, code: "DUPLICATE_CODE" });

    expect(await cardsOf(holder.id)).toMatchObject([
      { identifier: code("R2"), status: "active" },
    ]);
    expect(await auditOf(holder.id)).toHaveLength(0);
  });

  it("gives only one new card when two administrators replace it at once", async () => {
    const holder = await makeHolder("R3");

    const results = await Promise.all(
      ["R3-a", "R3-b"].map((suffix) =>
        replaceCredentialAction({
          identifier: code("R3"),
          newIdentifier: code(suffix),
          reason: "Perdido",
        }),
      ),
    );

    expect(results.filter((r) => r.success)).toHaveLength(1);
    const cards = await cardsOf(holder.id);
    expect(cards.map((c) => c.status)).toEqual(["active", "blocked"]);
    expect(await auditOf(holder.id)).toHaveLength(1);
  });
});

// ─── Limits ──────────────────────────────────────────────────────────────────

describe("who and what can be changed", () => {
  /** Every management action aimed at one card. */
  const attempts = (holderCode: string, identifier: string) => [
    addCredentialAction({ holderCode, identifier: code("X-new") }),
    blockCredentialAction({ identifier, reason: "Perdido" }),
    reactivateCredentialAction({ identifier }),
    replaceCredentialAction({ identifier, newIdentifier: code("X-new"), reason: "Perdido" }),
  ];

  it("is for administrators only", async () => {
    const holder = await makeHolder("L1");
    testCtx.role = "operator";
    for (const res of await Promise.all(attempts(code("L1"), code("L1")))) {
      expect(res).toMatchObject({ success: false, code: "UNAUTHORIZED" });
    }
    expect(await cardsOf(holder.id)).toMatchObject([{ status: "active" }]);
  });

  it("never reaches another tenant's cards", async () => {
    const theirs = await makeHolder("L2", otherType, otherTenant);
    for (const res of await Promise.all(attempts(code("L2"), code("L2")))) {
      expect(res).toMatchObject({ success: false, code: "NOT_FOUND" });
    }
    expect(await cardsOf(theirs.id)).toHaveLength(0);
    expect(await listHolderCredentials(theirs.id, otherTenant.id)).toMatchObject([
      { identifier: code("L2"), status: "active" },
    ]);
  });

  it("leaves an archived holder as it is", async () => {
    const holder = await makeHolder("L3");
    await archiveHolder(holder.id, { userId: USER_ID, tenantId: tenant.id });
    for (const res of await Promise.all(attempts(code("L3"), code("L3")))) {
      expect(res).toMatchObject({
        success: false,
        error: CREDENTIAL_MANAGEMENT_MESSAGES.holderArchived,
      });
    }
  });
});

// ─── Code change after a replacement ─────────────────────────────────────────

describe("changing a holder's number once its first card was replaced", () => {
  it.each([
    ["the application", (id: string, next: string) => updateHolderCode(id, tenant.id, next)],
    // The previous version updates only `holders`; the trigger does the rest.
    [
      "the temporary trigger",
      (id: string, next: string) =>
        db.update(holders).set({ code: next }).where(eq(holders.id, id)),
    ],
  ])("does not touch the blocked card (%s)", async (_who, rename) => {
    const holder = await makeHolder("N1");
    await replaceCredentialAction({
      identifier: code("N1"),
      newIdentifier: code("N1-new"),
      reason: "Perdido",
    });

    await rename(holder.id, code("N1-renamed"));

    expect((await cardsOf(holder.id)).map((c) => [c.identifier, c.status])).toEqual([
      [code("N1-new"), "active"],
      [code("N1"), "blocked"],
    ]);
  });
});

// ─── What the rest of the app shows ──────────────────────────────────────────

describe("search, history and feed", () => {
  it("finds a holder by any of its cards, once, and only in its tenant", async () => {
    const holder = await makeHolder("S1");
    await replaceCredentialAction({
      identifier: code("S1"),
      newIdentifier: code("lost-and-found"),
      reason: "Perdido",
    });
    const search = (text: string, typeId = holderType.id, tenantId = tenant.id) =>
      searchHolders([typeId], tenantId, { codeContains: text });

    for (const text of [code("S1"), "lost-and", PREFIX]) {
      const { data, total } = await search(text);
      expect(data.map((h) => h.id)).toEqual([holder.id]);
      expect(total).toBe(1);
    }
    expect((await search("lost-and", otherType.id, otherTenant.id)).total).toBe(0);
  });

  it("tells card changes and refused scans apart", async () => {
    await makeHolder("H1");
    await scan(code("H1"));
    await replaceCredentialAction({
      identifier: code("H1"),
      newIdentifier: code("H1-new"),
      reason: "Perdido",
    });
    await scan(code("H1"));

    const { data } = await getActionHistory(
      tenant.id,
      { logTypes: [...HISTORY_LOG_TYPES] },
      { page: 1, pageSize: 10 },
    );
    // Action is the 4th column of the export, Detail the last one.
    const rows = buildCsvFromEntries(data)
      .split("\n")
      .slice(1)
      .map((line) => line.split(","))
      .map((cells) => [cells[3], cells.at(-1)]);
    expect(rows).toEqual([
      ["Escaneo denegado", code("H1")],
      ["Carnet sustituido", `${code("H1")} → ${code("H1-new")} · Perdido`],
      ["Escaneo", "—"],
    ]);

    // The feed is about the door: scans only, the refused one flagged.
    const feed = await getActivityFeed(tenant.id);
    expect(feed.map((e) => [e.logType, e.credentialBlocked])).toEqual([
      ["scan", true],
      ["scan", false],
    ]);
  });
});
