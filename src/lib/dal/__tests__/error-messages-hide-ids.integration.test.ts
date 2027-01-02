/**
 * Integration tests: messages of typed DAL and lifecycle errors never carry an
 * internal identifier.
 *
 * `actionHandler` returns the message of a typed error to the browser, so an
 * id, a tenant id or an invitation token interpolated there is disclosed. Each
 * case provokes the real error and checks its message against every internal id
 * involved. Public identifiers (a holder's code) must still be named.
 *
 * WARNING: creates and deletes real data, prefixed `__test_errids_`.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { like } from "drizzle-orm";

import { db } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { enablePresenceControl } from "@/lib/server/presence/provisioning";

import {
  createActionDefinition,
  deactivateActionDefinition,
  getActionsForHolderType,
  updateActionDefinition,
} from "../actions";
import { createCardDesign, linkDesignToHolderType } from "../card-designs";
import { getHolderByCredential } from "../credentials";
import { DalError } from "../errors";
import { reorderFieldDefinitions, updateFieldDefinition } from "../field-definitions";
import { createHolderType } from "../holder-types";
import {
  createHolder,
  getHolderByCode,
  getHolderById,
  updateHolder,
  updateHolderCode,
} from "../holders";
import { getInvitationByToken } from "../invitations";
import { getMemberByUserId } from "../members";
import { createScanValidation } from "../scan-validations";
import { createTenant } from "../tenants";
import type { HolderTypeWithFields, HolderWithFields, Tenant } from "../types";

const TEST_PREFIX = "__test_errids_";
const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

let tenant: Tenant;
let type: HolderTypeWithFields;
let holder: HolderWithFields;

/** Run `fn`, require a typed error, and return the message a browser would get. */
async function publicMessage(fn: () => Promise<unknown>): Promise<string> {
  const error = await fn().then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DalError);
  return (error as DalError).message;
}

beforeAll(async () => {
  tenant = await createTenant({ name: `${TEST_PREFIX}Tenant` });
  type = await createHolderType(tenant.id, {
    name: `${TEST_PREFIX}Type`,
    fieldDefinitions: [{ name: "puntos", label: "Puntos", fieldType: "number", position: 0 }],
  });
  holder = await createHolder(type.id, tenant.id, "ERR-1", {
    [type.fieldDefinitions[0].id]: 3,
  });
  await createHolder(type.id, tenant.id, "ERR-2", {});
});

afterAll(async () => {
  await db.delete(tenants).where(like(tenants.name, `${TEST_PREFIX}%`));
});

describe("typed errors hide internal ids", () => {
  it("updateHolder with an unknown code names the code, not the tenant", async () => {
    const message = await publicMessage(() => updateHolder("NOPE", tenant.id, {}));
    expect(message).toContain("NOPE");
    expect(message).not.toMatch(UUID_PATTERN);
  });

  it("duplicate codes name the code, not the tenant", async () => {
    for (const run of [
      () => createHolder(type.id, tenant.id, "ERR-1", {}),
      () => updateHolderCode(holder.id, tenant.id, "ERR-2"),
    ]) {
      const message = await publicMessage(run);
      expect(message).toMatch(/ERR-[12]/);
      expect(message).not.toMatch(UUID_PATTERN);
    }
  });

  it("lookups by public code still name the code", async () => {
    expect(await publicMessage(() => getHolderByCode("NOPE", tenant.id))).toContain("NOPE");
    expect(await publicMessage(() => getHolderByCredential("NOPE", tenant.id))).toContain("NOPE");
  });

  it("getMemberByUserId hides the user id, which is not a UUID", async () => {
    const message = await publicMessage(() => getMemberByUserId(tenant.id, "user_abc123"));
    expect(message).not.toContain("user_abc123");
    expect(message).not.toMatch(UUID_PATTERN);
  });

  it("getInvitationByToken hides the token", async () => {
    const message = await publicMessage(() => getInvitationByToken("secret-token"));
    expect(message).not.toContain("secret-token");
  });

  it("unknown ids are not echoed back", async () => {
    const unknown = randomUUID();
    for (const run of [
      () => getHolderById(unknown, tenant.id),
      () => createHolder(type.id, tenant.id, "ERR-3", { [unknown]: "x" }),
      () =>
        createActionDefinition(type.id, tenant.id, {
          name: "x",
          actionType: "increment",
          targetFieldDefinitionId: unknown,
        }),
      () =>
        createScanValidation(type.id, tenant.id, {
          fieldDefinitionId: unknown,
          rule: "number_gt",
          errorMessage: "x",
          severity: "error",
        }),
      () => reorderFieldDefinitions(type.id, [unknown]),
    ]) {
      expect(await publicMessage(run)).not.toMatch(UUID_PATTERN);
    }
  });

  it("changing the type of a field with values names the field, not its id", async () => {
    const message = await publicMessage(() =>
      updateFieldDefinition(type.fieldDefinitions[0].id, tenant.id, { fieldType: "text" }),
    );
    expect(message).toContain("puntos");
    expect(message).not.toMatch(UUID_PATTERN);
  });

  it("system actions and fields are refused without their ids", async () => {
    await enablePresenceControl(tenant.id, type.id);
    const action = (await getActionsForHolderType(type.id, tenant.id)).find((a) => a.isSystem)!;

    for (const run of [
      () => updateActionDefinition(action.id, tenant.id, { name: "x" }),
      () => deactivateActionDefinition(action.id, tenant.id),
      () => updateFieldDefinition(action.targetFieldDefinitionId, tenant.id, { label: "x" }),
    ]) {
      const message = await publicMessage(run);
      expect(message).toContain("system");
      expect(message).not.toMatch(UUID_PATTERN);
    }
  });
  it("linking a second design does not name the linked one's id", async () => {
    const dimensions = { kind: "card", widthUnits: 85.6, heightUnits: 54, unit: "mm" } as const;
    const first = await createCardDesign(tenant.id, { name: `${TEST_PREFIX}D1`, ...dimensions });
    const second = await createCardDesign(tenant.id, { name: `${TEST_PREFIX}D2`, ...dimensions });
    await linkDesignToHolderType(tenant.id, first.id, type.id);

    const message = await publicMessage(() =>
      linkDesignToHolderType(tenant.id, second.id, type.id),
    );
    expect(message).toContain("already has a card design linked");
    expect(message).not.toMatch(UUID_PATTERN);
  });
});
