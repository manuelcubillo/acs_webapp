/**
 * Credential gate — pure logic, no I/O.
 *
 * Decides whether what was presented at the door may be used at all. It is
 * separate from the lifecycle gate on purpose: that one judges the HOLDER, this
 * one judges the CREDENTIAL. A perfectly valid holder can show up with a card
 * that was reported lost.
 *
 * A blocked credential is never overridable, whatever the tenant's
 * `allow_override_on_error` says: the point of blocking a lost card is that
 * nobody at the door can be talked into accepting it.
 *
 * See ADR `docs/context/decisions/2027-01-01-credentials.md`.
 */

import type { CredentialStatus } from "@/lib/dal/types";
import { CREDENTIAL_SCAN_MESSAGES } from "@/lib/validation/messages";

/** Result of evaluating the credential gate. */
export interface CredentialGateResult {
  outcome: "allowed" | "denied_blocked";
  /** Human-readable reason, null when `allowed`. */
  reason: string | null;
}

/**
 * Resolve the gate for a presented credential.
 *
 * @param status - The credential's status, or null when it is unknown (a resume
 *                 of a scan logged before credentials existed). Unknown is
 *                 allowed: there is nothing recorded that says otherwise.
 */
export function resolveCredentialGate(
  status: CredentialStatus | null,
): CredentialGateResult {
  return status === "blocked"
    ? { outcome: "denied_blocked", reason: CREDENTIAL_SCAN_MESSAGES.blocked }
    : { outcome: "allowed", reason: null };
}
