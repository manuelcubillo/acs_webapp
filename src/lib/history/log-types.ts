/**
 * Log types as `/history` presents them.
 *
 * `/history` is the audit surface, so it shows every `log_type`: operational
 * scans, action executions, manual edits (`card_edit`, added by migration 0022),
 * lifecycle transitions and credential changes. The dashboard FEED is an operational surface and
 * deliberately shows only `scan` and `action` — see `getActivityFeed`.
 *
 * PURE and dependency-free: the filter panel (client), the table row (client)
 * and the CSV builder (server) all read from here, so a row's label and its
 * exported label cannot drift. That drift is exactly how a presence row once
 * read "Presencia" in the table and "Entrada" in the export.
 *
 * Spanish, not i18n-wrapped; i18n is out of scope project-wide.
 */

import {
  credentialEventDetail,
  credentialEventLabel,
} from "@/lib/credentials/audit";
import {
  readBooleanAfterValue,
  readCredentialBlocked,
  readScannedIdentifier,
} from "@/lib/dal/metadata-keys";
import { presenceDirectionLabel } from "@/lib/presence/labels";
import { lifecycleStatusLabel } from "@/lib/holders/lifecycle-labels";
import type { LogType } from "@/lib/dal/types";

/** Every log type, in the order the filter panel offers them. */
export const HISTORY_LOG_TYPES: readonly LogType[] = [
  "scan",
  "action",
  "card_edit",
  "lifecycle",
  "credential",
] as const;

export const LOG_TYPE_LABEL: Record<LogType, string> = {
  scan: "Escaneo",
  action: "Acción",
  card_edit: "Edición",
  lifecycle: "Ciclo de vida",
  credential: "Carnets",
};

/** What a scan refused for a blocked credential reads as. */
export const DENIED_SCAN_LABEL = "Escaneo denegado";

/** The minimum a row must expose for its label to be derived. */
export interface LabelableRow {
  logType: LogType;
  actionName: string | null;
  isPresence: boolean;
  metadata: Record<string, unknown> | null;
}

/**
 * The text the "Acción" column shows for one row.
 *
 * Precedence, and the reasons for it:
 *   1. A presence toggle reads by DIRECTION — "Presencia" tells an operator
 *      nothing about which way the person went.
 *   2. Anything else with an action definition reads by that action's name.
 *   3. A scan refused for a blocked card says so: it must not look like an entry.
 *   4. A credential change reads by what was done to the card.
 *   5. Everything else reads by its log type. A `card_edit` or `lifecycle` row
 *      has no action definition at all, so without this it would fall through
 *      to the scan label and claim to be something it is not.
 *
 * @param row - Any row carrying the four fields above.
 * @returns The column text.
 */
export function historyRowLabel(row: LabelableRow): string {
  if (row.isPresence) {
    const after = readBooleanAfterValue(row.metadata);
    // Falls back to the action name when the after-value is unreadable, or when
    // the tenant later disabled presence and the flag no longer derives.
    if (after !== null) return presenceDirectionLabel(after);
  }
  if (row.logType === "action" && row.actionName) return row.actionName;
  if (isDeniedScan(row)) return DENIED_SCAN_LABEL;
  if (row.logType === "credential") {
    return credentialEventLabel(row.metadata) ?? LOG_TYPE_LABEL.credential;
  }
  return LOG_TYPE_LABEL[row.logType];
}

/** Whether a row is a scan refused because the card presented was blocked. */
export function isDeniedScan(row: Pick<LabelableRow, "logType" | "metadata">): boolean {
  return row.logType === "scan" && readCredentialBlocked(row.metadata);
}

/**
 * The Detail text of a row whose meaning lives in its metadata instead of in a
 * snapshot diff: a status transition, a credential change or a refused scan.
 *
 * Shared by the table and the CSV, like `historyRowLabel`.
 *
 * @returns The text, or null when the row's Detail comes from somewhere else.
 */
export function historyRowDetail(
  row: Pick<LabelableRow, "logType" | "metadata">,
): string | null {
  if (row.logType === "lifecycle") return lifecycleTransitionLabel(row.metadata);
  if (row.logType === "credential") return credentialEventDetail(row.metadata);
  if (isDeniedScan(row)) return readScannedIdentifier(row.metadata);
  return null;
}

/**
 * A lifecycle row's transition, spelled out: `Activo → Archivado`.
 *
 * Lifecycle rows carry no `holder_snapshot_id` — a status change is not a field
 * change — so the Detail column reads their `metadata.from` / `metadata.to`
 * instead of a snapshot diff. See `LifecycleLogMeta` in
 * `src/lib/server/lifecycle/holders.ts`.
 *
 * @param metadata - The row's `action_logs.metadata`.
 * @returns The transition, or null when the keys are missing.
 */
export function lifecycleTransitionLabel(
  metadata: Record<string, unknown> | null,
): string | null {
  if (!metadata) return null;
  if (metadata.from === undefined && metadata.to === undefined) return null;
  return `${lifecycleStatusLabel(metadata.from)} → ${lifecycleStatusLabel(metadata.to)}`;
}
