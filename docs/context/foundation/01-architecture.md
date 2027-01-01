# 01 · Architecture

**Last verified**: 2026-09-22 @ dbc2269

Schema: `src/lib/db/schema/access-control.ts` (+ `auth.ts`, `relations.ts`); each table's docblock carries its rationale. This file keeps only what a session needs before it knows its task; the module named per row holds the rest.

## 1. Data model

Fixed system columns plus dynamic fields via **FieldDefinition / FieldValue** (EAV, one typed column per type: `value_text`, `value_number`, `value_boolean`, `value_date`, `value_json`).

| Table | Module | Invariant |
| --- | --- | --- |
| `tenants` | `auth-tenants` | `scan_mode`, `scan_strategy`, `archive_retention_days`. `allow_override_on_error` lives in `dashboard_settings`. |
| `tenant_members`, `member_invitations` | `auth-tenants` | `removed_at` = soft-remove, hidden from every default query. Invitation `token` unique, 7-day expiry. |
| `holder_types` | `holder-types`, `lifecycle` | `status` (`lifecycle_status`; CHECK forbids `expired`); `presence_field_definition_id` FK `SET NULL`. |
| `field_definitions`, `action_definitions`, `scan_validations` | `fields`, `actions`, `validations` | No `tenant_id`: tenancy is transitive via `card_type_id` (`holderTypeId`, below). Soft delete via `is_active`. `is_system` rows are server-provisioned (#27). |
| `holders` | `holders`, `lifecycle` | `code` unique per `(tenant_id, code)`; `status` + trash metadata incl. `archived_via_type_id`; `current_snapshot_id` (`SET NULL`). |
| `field_values` | `fields` | Unique `(card_id, field_definition_id)`. `updated_at` is set by the `field_values_touch` trigger, never by code. |
| `credentials` | `scanning`, `holders` | `identifier` unique per tenant whatever the `type`; composite FK to `holders` (CASCADE). The door looks here, never at `holders.code`. |
| `holder_snapshots` | `holder-snapshots`, `history` | Immutable; deduplicated by `content_hash` against the CURRENT snapshot only; `holder_id` CASCADE. §5. |
| `action_logs` | `actions`, `history` | `tenant_id` denormalized; `card_snapshot_id` (`SET NULL`) + `snapshot_created`; shared `metadata` keys only via `src/lib/dal/metadata-keys.ts`. |
| `dashboard_settings`, `holder_type_summary_fields`, `holder_type_active_zone_fields` | `dashboard` | Feed strip and 3×3 `ActiveHolderZone` grid are configured separately on purpose (ADR `2026-08-04-active-card-summary-grid.md`); both join tables are hard-deleted and re-inserted on save. |
| `card_designs`, `holder_type_designs` | `card-designs` | One design per `(holder_type_id, kind)`; the link is hard-deleted on unlink, the design soft-deleted. |
| `departure_feedback` | `auth-tenants` | No FKs; written before the user/tenant is deleted. |
| `user`, `session`, `account`, `verification` | `auth-tenants` | Better Auth. `user.tenant_id` (no FK) is the session's tenant claim; membership is re-read on every guarded call. |

Enums: `field_type` `text | number | boolean | date | photo | select`; `action_type` `increment | decrement | check | uncheck | toggle`; `lifecycle_status` `active | inactive | archived | expired`; `tenant_role` `operator | admin | master`; `scan_mode` `camera | external_reader | both`; `log_type` `scan | action | lifecycle | card_edit | credential`.

## 2. Lifecycle

`inactive` = off, kept forever. `archived` = trash; the daily purge job (`/api/cron/purge-archived`, `vercel.json`) hard-deletes after `tenants.archive_retention_days`. `expired` = holders only, nothing sets it, treated like `inactive`. Transitions only through `src/lib/server/lifecycle/` (one data-modifying CTE each; holders `requireAdmin`, holder types `requireMaster`). Archiving a type cascades to its live holders via `archived_via_type_id`; restoring the type revives exactly those; restoring a holder whose type is still archived is refused. Lists exclude the trash with the opt-in `notArchived` scope (`src/lib/dal/scopes.ts`), never applied to `getHolderByCode` (holder detail) or `getHolderByCredential` (scan path, external API). Module `lifecycle`, ADR `2026-07-17-card-lifecycle-archiving.md`.

## 3. Operational scan vs informational consultation

Core invariant (ADR `2026-03-20-operational-vs-informational.md`): the entry path decides, never a toggle.

- **Operational**: the dashboard only. `DashboardSearchBar` → `DashboardView` → `executeScanWithAutoActionsAction(code)` → `ActiveHolderZone`. Typed codes and HID keystrokes both land in its autofocused input; `useExternalScanner` is **not** mounted on this route, so that focus is the only thing making a reader work here (module `scanning`). Logs `log_type='scan'`, runs `is_auto_execute` actions sequentially, feeds the activity feed.
- **Informational**: everything landing on `/holders/[code]`, including the `/holders/scan` camera/reader page, which resolves the credential and opens its holder. Never logged, never runs auto-actions; scan validations shown read-only.

HID readers are detected by an inter-character delay under 50 ms (`THRESHOLD_MS`, `src/hooks/useExternalScanner.ts`), mounted on `/holders/scan` and the holder search only; camera scanning is `html5-qrcode`. Module `scanning`.

## 4. Auth, roles, API surface

Roles are hierarchical (`operator` 1 < `admin` 2 < `master` 3, `src/lib/auth/role-hierarchy.ts`). `requireOperator` / `requireAdmin` / `requireMaster` (`src/lib/api/auth.ts`) read the Better Auth session, take `tenantId` from `session.user.tenantId` and re-read the `tenant_members` row on every call; they throw, never return null. At least one active `master` per tenant is enforced in `src/lib/dal/members.ts`.

Authorisation is page-level via guards, never in middleware. `src/proxy.ts` (Next 16's renamed middleware file) redirects cookie-less `/dashboard/:path*` requests to `/login` and does nothing else; the `(dashboard)` layout guards the whole group. ADR `2026-09-22-proxy-cookie-redirect.md`.

- **Server Actions** (`src/lib/actions/`): every browser mutation, wrapped by `actionHandler<T>` (`src/lib/api/response.ts`).
- **Header-authed routes**: `GET /api/holders/[code]`, `POST /api/holders/[code]/actions/[actionDefinitionId]/execute`; tenant from `x-tenant-id` (`TODO: API_AUTH`, #2). Refused outright when `NODE_ENV=production`.
- **Session-authed route**: `GET /api/photos/holders/[code]`, 302 to a signed storage URL (module `photos`, ADR `2026-07-17-stable-photo-routes.md`).
- **Others**: `/api/auth/[...all]` (Better Auth), `/api/cron/purge-archived` (`CRON_SECRET` bearer).

## 5. Audit: action logs and snapshots

`executeAction` (`src/lib/dal/actions.ts`) is read → compute → write → log; not atomic (`modules/actions.md`). Auto-actions run sequentially and stop at the first failure; with `allow_override_on_error` the run pauses for a confirmation modal (ADRs `2026-03-09-auto-actions-sequential.md`, `2026-03-15-allow-override-on-error.md`). `is_auto_execute` (runs on scan) and `is_operator_visible` (renders as a control) are independent columns.

`scanLogId` links auto-actions to their scan; `executeAction` merges it (`metadataExtra`) BEFORE the override flags, so a caller may annotate but never rewrite the verdict. Absent key = manual action; no backfill. ADR `2026-08-25-feed-grouping-and-scan-correlation.md`.

`holder_snapshots` freeze a holder's field state so `/history` and the feed show the values of the event, not today's. Contract (`src/lib/snapshots/`): dedupe against `holders.current_snapshot_id` only; payload sorted by `fieldDefinitionId`, sha256 over the canonical JSON, soft-deleted fields included, photos as object keys; five write paths (`createHolder`, `updateHolder`, `updateHolderCode`, `executeAction` after the write, `logScanEntry` before auto-actions) all call `captureHolderSnapshot`; `holder_snapshot_id IS NULL` = pre-0022 row, served by the live `field_values` fallback, which must never be removed. Reads: `loadSnapshotsForLogRows` + `projectSnapshotFields` (current config chooses the fields, the payload supplies values and labels) + `diffSnapshots`. Module `holder-snapshots`; ADRs `2026-08-28-card-snapshots-write-path.md`, `2026-08-28-card-snapshots-read-path.md`.

`/history` shows all four log types; its field-level filters match CURRENT values, permanently (module `history`). The feed shows `scan` and `action` only.

## 6. Presence

Direction comes from toggle semantics on a designated boolean (`holder_types.presence_field_definition_id`), not from logs. Read path: `holders → holder_types → field_values`, `status='active'` and `value_boolean=true` (partial index `field_values_presence_idx`); "inside since" is `field_values.updated_at`. Field and toggle action are `is_system` rows provisioned by `src/lib/server/presence/provisioning.ts`; a presence log row is recognised at read time by `isPresenceRowSql`, never stamped at write time. Module `presence`, ADR `2026-08-24-presence-control.md`.

## 7. Persistence and rendering

`src/lib/db/index.ts` is a lazy proxy (no build-time connection): `DB_DRIVER=neon` (default, HTTP) or `local` (node-postgres). Write for Neon: no `db.transaction()`. Dashboard pages export `dynamic = "force-dynamic"`. `src/lib/validation/` has two engines: form (`validateHolder`, the same function on client and server) and scan (`validateScan` → `{ passed, results[] }`). Field values only through `mapValueToColumn(fieldType, value)` / `extractValue(row, fieldType)`; rendering dispatches by `switch (fieldType)` in `DynamicFieldRenderer` / `DynamicFieldInput` (module `fields`).
