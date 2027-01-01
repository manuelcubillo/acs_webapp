/**
 * Unit tests for the external API tenant helper.
 *
 * The `x-tenant-id` header authenticates nobody (TODO: API_AUTH), so the
 * external API is off in production until per-tenant API keys exist.
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { getTenantFromHeader } from "../auth";
import { NotFoundError } from "@/lib/dal/errors";
import { AuthenticationError } from "../errors";

const TENANT_ID = "11111111-1111-1111-1111-111111111111";

/** Build a request carrying the given `x-tenant-id` header. */
function requestWithTenant(tenantId: string): Request {
  return new Request("https://example.test/api/holders/12345", {
    headers: { "x-tenant-id": tenantId },
  });
}

describe("getTenantFromHeader", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("throws NotFoundError in production even when the header is present", () => {
    vi.stubEnv("NODE_ENV", "production");

    expect(() => getTenantFromHeader(requestWithTenant(TENANT_ID))).toThrow(
      NotFoundError,
    );
  });

  it("does not name the tenant in the production error message", () => {
    vi.stubEnv("NODE_ENV", "production");

    try {
      getTenantFromHeader(requestWithTenant(TENANT_ID));
      expect.unreachable("expected getTenantFromHeader to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(NotFoundError);
      expect((err as NotFoundError).message).not.toContain(TENANT_ID);
    }
  });

  it("returns the header value outside production", () => {
    vi.stubEnv("NODE_ENV", "development");

    expect(getTenantFromHeader(requestWithTenant(TENANT_ID))).toBe(TENANT_ID);
  });

  it("still throws AuthenticationError outside production when the header is missing", () => {
    vi.stubEnv("NODE_ENV", "development");

    const request = new Request("https://example.test/api/holders/12345");

    expect(() => getTenantFromHeader(request)).toThrow(AuthenticationError);
  });
});
