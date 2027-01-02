# Module: holder-snapshots

**Last verified**: 2026-09-18 @ cc8e85a · **Last feature**: split out of `holders` (no behaviour change)

## Responsibility

Immutable frozen holder state behind the audit log: the snapshot payload and its hash, the one-query loader, the dedupe-and-chain CTE, the five write paths that capture a snapshot, and the read-side resolution, projection and diff that `/history` and the dashboard feed use. Log rows are produced by their writers (see the write-path table); the history table belongs to `history`.

## Key files

- `src/lib/snapshots/payload.ts` — **Pure**, no DB and no React: `buildHolderSnapshotPayload`, `hashHolderSnapshotPayload`, `canonicalPayloadJson`, `HOLDER_SNAPSHOT_PAYLOAD_VERSION`. The payload shape and its canonical hash. Unit-tested in `__tests__/payload.unit.test.ts` (20 cases).
- `src/lib/snapshots/source.ts` — `loadHolderSnapshotSource` / `buildHolderSnapshotFromDb`. ONE query, anchored on `holders` with LEFT JOINs outward, so a holder type with no field definitions still yields the holder's identity. The single reason a snapshot cannot be built from what a caller already holds — see "Holder snapshots" below.
- `src/lib/snapshots/ensure-snapshot.ts` — `ensureHolderSnapshot`: the dedupe + chain + pointer update, as one data-modifying CTE.
- `src/lib/snapshots/capture.ts` — `captureHolderSnapshot(tenantId, holderId)`: load → build → ensure. What the five write paths call.
- `src/lib/snapshots/diff.ts` — **Pure**: `diffSnapshots(previous, current)` → the field-level changes the `/history` Detail column renders, plus the synthetic `__code` / `__holderType` entries. `previous === null` returns nothing — a V0 is a state, not a transition. 13 unit tests.
- `src/lib/snapshots/project.ts` — **Pure**, and separate from `resolve.ts` precisely so the CLIENT can import it: `projectSnapshotFields` (config decides which fields, payload supplies values + labels) and `sanitizePayloadForClient` (strips photo object keys).
- `src/lib/snapshots/resolve.ts` — server-only: `loadSnapshotsForLogRows` (one query per page over the DISTINCT snapshot ids + their predecessors), `distinctSnapshotIds`, `loadClientSnapshots` (the sanitised map a Server Action returns).
- `src/lib/snapshots/index.ts` — barrel. ⚠️ Do NOT import it from a client component; it re-exports the DB-backed resolver and the `node:crypto` hasher. Import `./project` or `./diff` directly.
- `src/lib/snapshots/__tests__/` — unit tests (`payload`, `diff`) and integration tests (`ensure-snapshot`, `read-path`, `resolve`, `write-path`).

## Data model (relevant subset)

- `holder_snapshots(id, tenant_id, holder_id, previous_snapshot_id, payload, content_hash, created_at)` — immutable. `holder_id` `NOT NULL` + `CASCADE`; `holders.current_snapshot_id` and `action_logs.holder_snapshot_id` are both `SET NULL`.

The payload keys `cardTypeId` / `cardTypeName` keep their old name: they are hashed, so renaming them would create a false version of every holder.

## Main flows

### Holder snapshots (write path)

Every holder mutation freezes the resulting state into `holder_snapshots` via
`captureHolderSnapshot`, so a log row can say what the holder looked like *then*
instead of resolving values *now*. Deduplicated by content hash — a scan that
changes nothing creates no snapshot, it points at the one in force.

Five write paths, in the order that matters:

| Path | When | Log row |
| ---- | ---- | ------- |
| `createHolder` | after the initial `field_values` writes | none — creation auditing is out of scope |
| `updateHolder` | after the value upserts + the `updated_at` bump | `card_edit`, **only if `created === true`** |
| `updateHolderCode` | after the code write | `card_edit`, **only if `created === true`** |
| `executeAction` | after the value write, read FRESH | the `action` row, stamped |
| `logScanEntry` | BEFORE auto-actions run | the `scan` row, stamped |

⚠️ **`logScanEntry`'s position is load-bearing.** The scan row is logged before
any auto-action executes, so its snapshot is the state the operator's scan
actually observed. Moving either the call or the capture inside it would make the
scan row report the post-action state.

⚠️ **`updateHolder` gates on the hash, not on "an UPDATE ran".** `useHolderForm`
submits its seed map wholesale, so an ordinary save re-writes untouched values
and every upsert reports a row affected. Gating on that would fill the history
with empty edit rows.

⚠️ **A snapshot cannot be built from what a caller already holds.**
`HolderWithFields.fields` comes from `enrichFieldValues`, which maps over
`field_values` ROWS — a field with no value is absent — and its definitions come
from `getFieldDefinitionsByHolderType`, which filters `is_active = true`. Neither
carries the holder type name. So `loadHolderSnapshotSource` is one extra indexed
query, shared by all five paths rather than five projections that could
disagree. The scan path goes from ~6 queries to ~7.

No backfill: a pre-existing holder bootstraps its V0 lazily on the first scan or
edit, because `NULL IS DISTINCT FROM $hash`. ADR
`2026-08-28-card-snapshots-write-path.md`.

`code` is part of the payload, so `updateHolderCode` versions the holder too and
writes its own `card_edit` row (`executedBy` threaded from `requireAdmin()`,
like `updateHolder`). It is the only write path whose change shows up in the
Detail column under a synthetic field id rather than a real one.

### Holder snapshots (read path)

`/history` and the dashboard feed both resolve a page of log rows through
`loadSnapshotsForLogRows` + `projectSnapshotFields`, falling back to the live
`field_values` join per row when `holder_snapshot_id` is NULL. That fallback is the
only thing serving pre-0022 rows and must not be deleted. Details in
`modules/history.md` and `modules/dashboard.md`; ADR
`2026-08-28-card-snapshots-read-path.md`.

## Module interactions

- Called by: `createHolder`, `updateHolder`, `updateHolderCode`, `executeAction` and `logScanEntry`, each through `captureHolderSnapshot`.
- Read by: `history` (Detail column) and `dashboard` (feed), through `loadSnapshotsForLogRows` + `projectSnapshotFields`.

## Recent changes

- 2027-01-01 — Renamed from card snapshots; payload and hash unchanged. ADR `2027-01-01-card-to-holder-rename.md`.
- 2026-09-19 — Split out of `modules/holders.md`; earlier entries remain there.
