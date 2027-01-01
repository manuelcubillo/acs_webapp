/**
 * Holder snapshots — barrel export.
 *
 * An immutable, content-deduplicated copy of a holder's full field state.
 * `action_logs` rows point at the snapshot in force when they were written, so
 * an audit row stops meaning something different every time the holder is edited.
 *
 * A2 added the read path: `loadSnapshotsForLogRows` resolves a page of log
 * rows' snapshots in one query, `projectSnapshotFields` turns a payload into
 * the fields a surface renders, and `diffSnapshots` produces the `/history`
 * Detail column.
 *
 * See ADRs `docs/context/decisions/2026-08-28-card-snapshots-write-path.md`
 * and `docs/context/decisions/2026-08-28-card-snapshots-read-path.md`.
 */

export {
  buildHolderSnapshotPayload,
  buildHolderSnapshot,
  hashHolderSnapshotPayload,
  canonicalPayloadJson,
  HOLDER_SNAPSHOT_PAYLOAD_VERSION,
  type HolderSnapshotPayload,
  type HolderSnapshotField,
  type HolderSnapshotFieldInput,
  type HolderSnapshotSource,
  type HolderSnapshotValue,
} from "./payload";

export {
  ensureHolderSnapshot,
  type EnsureHolderSnapshotInput,
  type EnsureHolderSnapshotResult,
} from "./ensure-snapshot";

export { loadHolderSnapshotSource, buildHolderSnapshotFromDb } from "./source";

export { captureHolderSnapshot } from "./capture";

export {
  diffSnapshots,
  SNAPSHOT_CODE_FIELD_ID,
  SNAPSHOT_HOLDER_TYPE_FIELD_ID,
  SNAPSHOT_CODE_LABEL,
  SNAPSHOT_HOLDER_TYPE_LABEL,
  type SnapshotFieldChange,
} from "./diff";

export {
  loadSnapshotsForLogRows,
  loadClientSnapshots,
  distinctSnapshotIds,
  type ResolvedSnapshot,
  type SnapshotLookup,
  type SnapshotPayloadMap,
} from "./resolve";

export {
  projectSnapshotFields,
  sanitizePayloadForClient,
  type SummaryFieldConfig,
  type DisplayField,
} from "./project";
