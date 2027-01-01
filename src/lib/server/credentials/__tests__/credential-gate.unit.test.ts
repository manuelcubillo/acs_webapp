/** Unit tests for the credential gate (pure logic). */

import { describe, it, expect } from "vitest";
import { resolveCredentialGate } from "../credential-gate";
import { CREDENTIAL_SCAN_MESSAGES } from "@/lib/validation/messages";

describe("resolveCredentialGate", () => {
  it("allows an active credential", () => {
    expect(resolveCredentialGate("active")).toEqual({ outcome: "allowed", reason: null });
  });

  it("denies a blocked credential, with a reason", () => {
    expect(resolveCredentialGate("blocked")).toEqual({
      outcome: "denied_blocked",
      reason: CREDENTIAL_SCAN_MESSAGES.blocked,
    });
  });

  it("allows an unknown credential (scan logged before credentials existed)", () => {
    expect(resolveCredentialGate(null).outcome).toBe("allowed");
  });
});
