/**
 * What a `credential` row of `action_logs` records, and how `/history` reads it.
 *
 * PURE and dependency-free: the service that writes the rows (server), the
 * history table (client) and the CSV builder (server) all share this shape.
 *
 * Identifiers are stored as text, not as ids: the row must keep reading the same
 * after the credential changes or is purged.
 */

export type CredentialEvent = "added" | "blocked" | "reactivated" | "replaced";

/** `action_logs.metadata` of a `credential` row. */
export interface CredentialAuditMeta {
  event: CredentialEvent;
  /** The credential changed; on `replaced`, the new one. */
  identifier: string;
  /** The credential blocked by a replacement. Only on `replaced`. */
  previousIdentifier?: string;
  /** Why it was blocked. Only on `blocked` and `replaced`. */
  reason?: string;
}

const EVENT_LABEL: Record<CredentialEvent, string> = {
  added: "Carnet añadido",
  blocked: "Carnet bloqueado",
  reactivated: "Carnet reactivado",
  replaced: "Carnet sustituido",
};

/** Read a non-empty string out of untyped metadata. */
function readText(metadata: Record<string, unknown> | null, key: string): string | null {
  const value = metadata?.[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** The change, in words. Null when the metadata names none this version knows. */
export function credentialEventLabel(
  metadata: Record<string, unknown> | null,
): string | null {
  const event = readText(metadata, "event");
  return event !== null && Object.hasOwn(EVENT_LABEL, event)
    ? EVENT_LABEL[event as CredentialEvent]
    : null;
}

/** Which card, and why: `1234 → 5678 · Perdido`. Null when no card is named. */
export function credentialEventDetail(
  metadata: Record<string, unknown> | null,
): string | null {
  const identifier = readText(metadata, "identifier");
  if (identifier === null) return null;

  const previous = readText(metadata, "previousIdentifier");
  const reason = readText(metadata, "reason");
  const cards = previous === null ? identifier : `${previous} → ${identifier}`;
  return reason === null ? cards : `${cards} · ${reason}`;
}
