/** Unit tests for the endpoint that starts the nightly backup. GitHub is mocked. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// The API barrel pulls in the session guards, which need a database.
vi.mock("@/lib/api", async () => await import("@/lib/api/response"));

import { GET } from "../route";

const SECRET = "test-cron-secret";
const TOKEN = "test-dispatch-token";
const fetchMock = vi.fn<typeof fetch>();

/** Calls the endpoint with the given `Authorization` header. */
function call(authorization?: string) {
  return GET(
    new NextRequest("https://example.test/api/cron/launch-backup", {
      headers: authorization ? { authorization } : {},
    }),
  );
}

describe("GET /api/cron/launch-backup", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.stubEnv("BACKUP_DISPATCH_TOKEN", TOKEN);
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockReset().mockResolvedValue(Response.json({}, { status: 200 }));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("asks GitHub to run the backup workflow on main", async () => {
    const response = await call(`Bearer ${SECRET}`);

    expect(response.status).toBe(202);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "https://api.github.com/repos/manuelcubillo/acs_webapp/actions/workflows/nightly-backup.yml/dispatches",
    );
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(JSON.stringify({ ref: "main" }));
    expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${TOKEN}`);
  });

  it.each([undefined, "Bearer wrong", `Bearer ${SECRET}x`, SECRET])(
    "refuses the authorization header %s without calling GitHub",
    async (authorization) => {
      expect((await call(authorization)).status).toBe(401);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("refuses every request when CRON_SECRET is unset", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
    expect((await call("Bearer undefined")).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers 502 without calling GitHub when the token is missing", async () => {
    vi.stubEnv("BACKUP_DISPATCH_TOKEN", "");
    expect((await call(`Bearer ${SECRET}`)).status).toBe(502);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers 502 when GitHub refuses, without revealing the token", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
    const response = await call(`Bearer ${SECRET}`);

    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain(TOKEN);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain("401");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(TOKEN);
  });

  it("answers 502 when GitHub cannot be reached", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    expect((await call(`Bearer ${SECRET}`)).status).toBe(502);
  });
});
