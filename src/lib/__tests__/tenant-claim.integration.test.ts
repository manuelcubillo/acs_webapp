/**
 * The session's tenant claim (`user.tenant_id`) is the value every role guard
 * trusts as the tenant of record, so only the server may write it.
 *
 * Two halves, both needed:
 *  · no client request can set it — neither the session holder's
 *    `POST /api/auth/update-user` nor an unauthenticated sign-up body;
 *  · every server-side writer of the claim still lands its value, and the
 *    session picks it up without a re-login, so making the field server-only
 *    does not silently break onboarding, invitations or member management.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { randomBytes, randomUUID } from "crypto";
import { eq, like } from "drizzle-orm";

// Server Actions and guards read the caller's cookies through `next/headers`;
// outside a request scope the test supplies them.
const requestHeaders = vi.hoisted(() => ({ current: new Headers() }));
vi.mock("next/headers", () => ({
  headers: async () => requestHeaders.current,
}));

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { user, tenants } from "@/lib/db/schema";
import { requireMaster } from "@/lib/api/auth";
import { createTenant, deleteTenant } from "@/lib/dal/tenants";
import { addMember, getMemberByUserId } from "@/lib/dal/members";
import { createInvitation } from "@/lib/dal/invitations";
import { createTenantWithMasterAction } from "@/lib/actions/tenants";
import { acceptInvitationAction } from "@/lib/actions/invitations";
import {
  createAndAddMemberAction,
  removeMemberAction,
} from "@/lib/actions/members";
import type { ActionResult } from "@/lib/api";
import type { Tenant } from "@/lib/dal/types";

const PREFIX = "__test_tclaim_";
const EMAIL_PREFIX = "tclaim-";
const EMAIL_DOMAIN = "@example.com";
const ORIGIN = "http://localhost:3000";
const PASSWORD = "tclaim-password-1";

let tenant: Tenant;

/** Unwrap a Server Action result, failing the test with its own error text. */
function unwrap<T>(result: ActionResult<T>): T {
  if (!result.success) throw new Error(`action failed: ${result.error}`);
  return result.data;
}

/** Unique suffix so reruns never collide on email / username. */
function uid(): string {
  return randomBytes(4).toString("hex");
}

/**
 * Sign up through the public Better Auth endpoint, exactly as the browser
 * does, and return the new user's id plus the `cookie` header its session
 * cookies form. `extraBody` is merged into the request body so a test can
 * send fields a client should not be allowed to set.
 */
async function signUpWithSession(
  extraBody: Record<string, unknown> = {},
): Promise<{ userId: string; email: string; cookie: string }> {
  const suffix = uid();
  const email = `${EMAIL_PREFIX}${suffix}${EMAIL_DOMAIN}`;
  const res = await auth.handler(
    new Request(`${ORIGIN}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({
        name: `${PREFIX}${suffix}`,
        email,
        username: `tclaim_${suffix}`,
        password: PASSWORD,
        ...extraBody,
      }),
    }),
  );
  expect(res.status).toBe(200);
  const body = (await res.json()) as { user: { id: string } };
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  expect(cookie).toContain("session_token=");
  return { userId: body.user.id, email, cookie };
}

async function readClaim(userId: string): Promise<string | null> {
  const [row] = await db
    .select({ tenantId: user.tenantId })
    .from(user)
    .where(eq(user.id, userId));
  return row.tenantId;
}

async function readClaimByEmail(email: string): Promise<string | null> {
  const [row] = await db
    .select({ tenantId: user.tenantId })
    .from(user)
    .where(eq(user.email, email));
  return row.tenantId;
}

/** Act as the holder of `cookie` for the next Server Action or guard call. */
function actAs(cookie: string): void {
  requestHeaders.current = new Headers({ cookie, origin: ORIGIN });
}

beforeAll(async () => {
  tenant = await createTenant({ name: `${PREFIX}T` });
});

afterAll(async () => {
  // Deleting a user cascades its sessions, accounts, memberships and invitations.
  await db.delete(user).where(like(user.email, `${EMAIL_PREFIX}%${EMAIL_DOMAIN}`));
  for (const t of await db.select().from(tenants).where(like(tenants.name, `${PREFIX}%`))) {
    await deleteTenant(t.id);
  }
});

describe("no client request can write the tenant claim", () => {
  it("POST /api/auth/update-user leaves user.tenant_id unchanged", async () => {
    const { userId, cookie } = await signUpWithSession();
    await addMember(tenant.id, userId, { role: "operator" });
    await db.update(user).set({ tenantId: tenant.id }).where(eq(user.id, userId));

    await auth.handler(
      new Request(`${ORIGIN}/api/auth/update-user`, {
        method: "POST",
        headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify({ tenantId: randomUUID() }),
      }),
    );

    expect(await readClaim(userId)).toBe(tenant.id);
  });

  it("POST /api/auth/update-user cannot give a tenant-less user a claim", async () => {
    const { userId, cookie } = await signUpWithSession();

    await auth.handler(
      new Request(`${ORIGIN}/api/auth/update-user`, {
        method: "POST",
        headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify({ tenantId: tenant.id }),
      }),
    );

    expect(await readClaim(userId)).toBeNull();
  });

  it("an unauthenticated sign-up cannot pick its own tenant", async () => {
    const { userId } = await signUpWithSession({ tenantId: tenant.id });

    expect(await readClaim(userId)).toBeNull();
  });
});

describe("server-side writers still set the tenant claim", () => {
  it("onboarding: the claim is set and the live session sees it", async () => {
    const { userId, cookie } = await signUpWithSession();
    actAs(cookie);

    const created = unwrap(await createTenantWithMasterAction({ name: `${PREFIX}onboarding` }));

    expect(await readClaim(userId)).toBe(created.id);

    // The cookie is the one issued at sign-up, when the user had no tenant.
    // A guard must still resolve the new tenant without a re-login.
    const ctx = await requireMaster();
    expect(ctx).toMatchObject({ userId, tenantId: created.id, role: "master" });
  });

  it("invitation, new user: acceptInvitationAction sets the claim to the inviting tenant", async () => {
    const inviter = await signUpWithSession();
    const email = `${EMAIL_PREFIX}${uid()}${EMAIL_DOMAIN}`;
    const token = randomBytes(32).toString("hex");
    await createInvitation(tenant.id, {
      email,
      role: "operator",
      token,
      invitedByUserId: inviter.userId,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });

    const result = unwrap(await acceptInvitationAction({
      token,
      name: `${PREFIX}invitee`,
      username: `tclaim_${uid()}`,
      password: PASSWORD,
    }));

    expect(result).toEqual({ userCreated: true });
    expect(await readClaimByEmail(email)).toBe(tenant.id);
  });

  it("invitation, existing user: acceptInvitationAction sets a null claim to the inviting tenant", async () => {
    const inviter = await signUpWithSession();
    const invitee = await signUpWithSession();
    const token = randomBytes(32).toString("hex");
    await createInvitation(tenant.id, {
      email: invitee.email,
      role: "operator",
      token,
      invitedByUserId: inviter.userId,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });

    const result = unwrap(await acceptInvitationAction({ token }));

    expect(result).toEqual({ userCreated: false });
    expect(await readClaim(invitee.userId)).toBe(tenant.id);
  });

  it("members: createAndAddMemberAction sets the claim, removeMemberAction clears it", async () => {
    const admin = await signUpWithSession();
    await addMember(tenant.id, admin.userId, { role: "master" });
    await db.update(user).set({ tenantId: tenant.id }).where(eq(user.id, admin.userId));
    actAs(admin.cookie);

    const created = unwrap(await createAndAddMemberAction({
      email: `${EMAIL_PREFIX}${uid()}${EMAIL_DOMAIN}`,
      name: `${PREFIX}member`,
      username: `tclaim_${uid()}`,
      password: PASSWORD,
      role: "operator",
    }));

    expect(await readClaim(created.userId)).toBe(tenant.id);

    const member = await getMemberByUserId(tenant.id, created.userId);
    unwrap(await removeMemberAction(member.id));

    expect(await readClaim(created.userId)).toBeNull();
  });
});
