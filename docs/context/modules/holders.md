# Module: holders

**Last verified**: 2026-09-18 @ cc8e85a · **Last feature**: the holder form and its filters handle a multi-select value

## Responsibility

Holders: creation, editing, viewing, searching, and the multiple UI representations (list, table, profile). Rendering dynamic fields on Holders. Does **not** own field-definition logic (see `fields`), action execution (see `actions`), status transitions and trash (see `lifecycle`) or frozen snapshots (see `holder-snapshots`).

## Key files

- `src/app/(dashboard)/holders/page.tsx` — Holder list + search (OPERATOR+). Reads the whole view state from `searchParams` and server-renders **that** result set; also reads `?flash` to show a `FlashMessage` after a lifecycle redirect.
- `src/lib/holders/list-params.ts` — View state ↔ query string: `parseHolderListParams`, `buildHolderListQuery`, `sanitizeHolderListQuery` (the whitelist for the `cq` return blob), `HOLDER_LIST_PAGE_SIZE` + `toPagination` (shared by server page and client list). Dependency-free.
- `src/lib/holders/return-origin.ts` — Both directions of the origin params: `holderDetailHref(code, origin, viewQuery)` for the lists, `resolveHolderOrigin({ from, cq, hq })` for the detail and edit pages. Owns `from` / `cq` / `hq` so a rename cannot half-happen.
- `src/lib/holders/scroll-restore.ts` — `rememberHolderListScroll` / `consumeHolderListScroll`. One-shot `sessionStorage` offset keyed by the query it was taken under.
- `src/lib/navigation/query-codec.ts` — Defensive readers for URL state (`readParam`, `parseUuidList`, `parsePage`, `parseFieldFilters`), shared with `history`.
- `src/lib/navigation/return-scroll.ts` — `createScrollMemory` (the one-shot keyed store) plus `PAGE_SCROLL_SLOT` / `readPageScroll` / `restorePageScroll`. `DashboardShell` scrolls an inner `<main>`, so page offsets never come from `window.scrollY`.
- `src/app/(dashboard)/holders/new/page.tsx` — Create shell (ADMIN+). Requires `?holderTypeId`.
- `src/app/(dashboard)/holders/new/HolderNewClient.tsx` — `HolderForm` in create mode, with `allowAutoCode`. Maps an empty submitted code to an omitted `code` field, and reads the created code back from `res.data.code` for the success banner — under automatic assignment the client never knew it.
- `src/lib/card-codes/` — Code generation, self-contained and side-effect free (no DB, no session, no env). `constants.ts` (MIN_LENGTH 5 / MAX_LENGTH 12 / MAX_ATTEMPTS_PER_LENGTH 8 — safe to import client-side, and the create form does), `generate.ts` (`generateNumericCode(length, randomBytes?)`, injectable CSPRNG, rejection sampling to avoid modulo bias), `plan.ts` (`nextAttempt` — the adaptive policy as a pure transition), `allocate.ts` (`withGeneratedCode` + `CardCodeExhaustedError`).
- `src/app/(dashboard)/holders/[code]/page.tsx` — Detail view (OPERATOR+). Always informational. Renders `HolderDetailClient`. `?from=` selects the back link — `holders` | `archived` | `history` | (default) the dashboard — and `?cq=` / `?hq=` carry the list view to return to. Resolved by `resolveHolderOrigin`, which re-validates both blobs, so the href can only ever be that list with known parameters. The origin is forwarded to the Edit link. ADRs `2026-08-02-history-url-state-and-return.md`, `2026-08-02-card-list-url-state-and-return.md`.
- `src/components/holders/HolderDetailClient.tsx` — Client component managing holder state, scan-result state, and action execution on the detail page. Mounts `HolderActions` + `ScanAlerts`.
- `src/app/(dashboard)/holders/[code]/edit/page.tsx` — Edit shell (ADMIN+). Renders `HolderEditClient` (field values) + `HolderLifecycleControls` (status). Re-reads the origin params and hands both children where to go, so leaving the editor keeps the detail's back link intact.
- `src/app/(dashboard)/holders/[code]/edit/HolderEditClient.tsx` — `HolderForm` in edit mode. Save and cancel both go to `returnHref` (the detail, origin included).
- `src/components/holders/HolderForm.tsx` — Uses `useHolderForm`, renders `DynamicFieldInput` per field. Its `fields` prop is pre-filtered with `excludeSystemFields` by both loaders, so the operator can never set a system field by hand. `code` is a system column, so it is a dedicated `Input` outside that list, with its value and validation held in the component (`useHolderForm` never sees it). `allowAutoCode` (create only) adds the automatic-assignment `Switch`; with it on, the code input is hidden, no code validation runs, and `onSubmit` receives `""`.
- `src/components/holders/HolderList.tsx` — Tabs: list / table / profile. Holds the view as one `HolderListViewState`; every control goes through `commit`, which renders, publishes to the URL and refetches together. Owns the "Filtros" panel: holder-type pills first (applied on click), then `FieldFilterBuilder` (a draft applied by "Aplicar filtros").
- `src/components/holders/HolderStatusFilter.tsx` — Segmented status filter (Todos / Activos / Inactivos), mirrors `HolderViewToggle`. `Inactivos` groups inactive + expired.
- `src/components/shared/HolderStatusBadge.tsx` — Lifecycle-status chip (active / inactive / expired / archived) in neutral chrome, never a `--state-*` colour; icon + label.
- `src/lib/holders/lifecycle-labels.ts` — `LIFECYCLE_STATUS_LABEL`: the Spanish status labels shared by `HolderStatusBadge` and the `/history` Detail column. Dependency-free.
- `src/components/holders/HolderTableView.tsx` — Table + `useHolderColumns` + `HolderColumnSelector`. Passes `holder.code` + the holder's own `fieldDefinitionId` to each renderer (see "Photo rendering in lists").
- `src/components/holders/mergeFieldColumns.ts` — `mergeFieldColumns`: collapses same-name fields across holder types into one display column, client-side, no database (see "Photo rendering in lists" for the `fieldIdMap` consequence).
- `src/components/holders/HolderProfileView.tsx` — Single-holder detail view. Same code + field-id threading as the table.
- `src/components/holders/HolderSearch.tsx` — Search + filter interface.
- `src/components/shared/FieldFilterBuilder.tsx` — Field-level filter rows (field / operator / value), shared with `history`. A `select` field's value input is a dropdown populated by `getSelectOptions` (see `modules/fields.md` → "Select options"); every other type gets a typed `Input`. The text operators it produces match a multi-select's `value_json` array as well as `value_text`, via `src/lib/dal/field-value-sql.ts`.
- `src/components/holders/HolderViewToggle.tsx` — Toggle between list / table / profile.
- `src/components/holders/HolderColumnSelector.tsx` — Column visibility picker (localStorage via `useHolderColumns`).
- `src/components/holders/ScanAlerts.tsx` — Displays `ScanValidationResult` entries.
- `src/hooks/useHolderForm.ts` — Field values + `validateHolder` + per-field error clearing.
- `src/hooks/useHolderColumns.ts` — localStorage-persisted column visibility. Reads storage in an effect **after** mount, never in the `useState` initializer (see "Column visibility and hydration").
- `src/lib/dal/holders.ts` — `getHolderByCode`, `getHolderById`, `getHolderLifecycleStatus` (light status-only lookup for the action gate), `countLiveHoldersForHolderType` (non-archived count for the archive cascade warning), `listArchivedHolders` (trash listing: only archived, joins the archiver's name), `searchHolders` (accepts a `status` filter: all/active/inactive), create/update. `createHolder(holderTypeId, tenantId, code: string | null | undefined, values)` — a blank code triggers generation (see "Code assignment").
- `src/lib/dal/photo-urls.ts` — `stripHolderPhotoKeys` / `stripHolderListPhotoKeys`: the photo-key redaction every holder producer runs before a client sees the holder (see "Photo rendering in lists").
- `src/lib/actions/holders.ts` — Server Actions: `getHolderByCodeAction` (informational lookup), `getHolderByIdAction`, `executeScanWithAutoActionsAction` (operational scan + auto-actions), `resumeAutoActionsAction` (override continuation), `validateBeforeActionAction`, `createHolderAction`, `updateHolderAction`, `updateHolderCodeAction`, `deleteHolderAction` (deprecated wrapper over `deactivateHolder`), `listHoldersAction`, `searchHoldersAction`.
- `src/app/api/holders/[code]/route.ts` — External GET by code (uses `x-tenant-id`).

## Data model (relevant subset)

- `holders(id, code, holder_type_id, tenant_id, status, archived_at, archived_by, status_before_archive, archived_via_type_id, current_snapshot_id, timestamps)` — unique `(tenant_id, code)`.
- `field_values(id, card_id, field_definition_id, value_text, value_number, value_boolean, value_date, value_json, timestamps)`.

Primary lookup: `code + tenantId`. UUID is internal only.

## Main flows

### Create

1. `/holders/new?holderTypeId=...` → server component fetches `getHolderTypeWithFullSchema`.
2. `HolderForm` renders the code control (see "Code assignment") + `DynamicFieldInput` for each field definition.
3. Submit → Server Action validates + creates `holder` + writes `field_values` + takes the holder's **V0 snapshot** (no log row — creation auditing is out of scope).
4. `HolderNewClient` shows the success banner using the **created** holder's code and remounts the form.

### Code assignment (manual or automatic)

`holders.code` is a system column, not a field definition, so it has its own input and its
own path through every layer.

- **Manual** — the code is used verbatim, any charset (it is usually printed on a
  pre-existing physical card). No format validation anywhere. `createHolder` pre-checks
  availability and throws `DuplicateCodeError`.
- **Automatic** (create form default) — the form submits `""`, `HolderNewClient` omits the
  `code` field, and `createHolder` allocates one: generate `MIN_LENGTH` random digits,
  attempt the insert, and on a `(tenant_id, code)` unique violation generate another —
  8 attempts per length, then one more digit, up to `MAX_LENGTH`.

⚠️ There is deliberately **no pre-check SELECT** on the generated path. Neon HTTP has no
interactive transactions, so check-then-insert is racy; the `cards_tenant_code_unique`
index is the arbiter. The collision is recognised by `isUniqueViolation(err,
HOLDERS_TENANT_CODE_UNIQUE)` (see `modules/infrastructure.md`) — narrowed to that one
constraint, so no other failure can be retried away as a collision. Only the holder row is
inside the loop; `field_values` are written after a code is secured.

⚠️ The code is a **string at every step**. A generated code may start with zeros
(`"00042"`); parsing it as a number anywhere destroys it.

The length policy is per code, never persisted — no tenant counter, no per-holder-type
`code_generation` column (deliberately deferred). Codes of different lengths coexist by
design. ADR `2026-08-06-autogenerated-card-codes.md`.

### Edit

1. Same loader pattern, pre-fills form values via `extractValue(fieldType, row)` per field.
2. Submit writes the diff (insert / update per field value).
3. `updateHolder` then snapshots and, **only if the content hash changed**, writes a
   `log_type = 'card_edit'` audit row carrying `executed_by` (threaded from
   `requireAdmin()` — the DAL never reads a session). Before 2026-08-28 a manual
   edit left no trace at all. The row is now visible in `/history`, with the
   fields it changed in the Detail column.

⚠️ `initialValues` is scoped to **the fields the form renders**, not all of `holder.fields`. `useHolderForm` seeds its state from that map and submits it **wholesale**, so a value included but not rendered is silently re-written on every save. For the presence field that is not harmless: the re-write fires the `field_values_touch` trigger and "Dentro desde" would reset whenever somebody edited an unrelated field.

### Holder snapshots

Every holder mutation freezes the resulting state; the write paths, the dedupe rule and the read path are in `modules/holder-snapshots.md`.

### Design preview (holder detail)

If the holder's holder type has a linked `holder` design, the detail page shows a "Ver diseño" button (`CardDesignPreviewButton`). Clicking opens `CardDesignPreviewModal` which calls `renderDesignToDataURL()` (Canvas API) with the holder's live field values and offers a "Descargar PNG" download. No extra server fetch is needed; field values are serialised by the server component. The page also forwards the design's `outputWidthCm` / `outputHeightCm` (already on the DAL row) so the download honours the design's configured physical size — see `modules/card-designs.md`.

### Holder detail (always informational)

**Canonical invariant** (verbatim from `src/app/(dashboard)/holders/[code]/page.tsx` JSDoc):
> *"This page does NOT log a scan entry or run auto-actions."*

The server component fetches the holder + actions + scan validations and passes them to `HolderDetailClient`. `HolderDetailClient` manages state (holder refresh after each manual action, scan-result re-evaluation). `HolderActions` now filters on **`is_operator_visible`**, not `!is_auto_execute` — see `modules/actions.md`.

⚠️ **Deliberate exception to the informational invariant.** A `toggle` action renders here as a switch, and flipping it DOES mutate the holder and write an `action_logs` row — that is how a concierge corrects a wrong presence state. The invariant that still holds is the one quoted above: this page logs no **scan** and fires no **auto-actions**. Only an explicit operator action mutates anything, which was already true of every other action button. See ADR `2026-08-24-presence-control.md`.

The value grid renders `excludeSystemFields(holder.fields)`: a system field's value is machine state, not a holder attribute.

### Search

`searchHoldersAction` supports multi-holder-type search with a `codeContains` partial match **and** field-level filters (same 15 operators as the history feature: `contains`, `starts_with`, `equals_text`, `eq`, `gt`, `lt`, `gte`, `lte`, `between`, `is_true`, `is_false`, `date_eq`, `date_before`, `date_after`, `date_between`) **and** a lifecycle `status` filter (phase 3: `all` | `active` | `inactive`, where `inactive` groups inactive + expired). `archived` is never selectable — the `notArchived` scope always applies.

### View state in the URL

The holder types, search, status, field filters, view mode and page live in the
query string — `ct` (comma-separated), `q`, `status`, `ff` (JSON), `view`,
`page` — so a filtered list is shareable, survives a reload, and can be handed
to another page and rebuilt. The server page parses them and renders the
requested result set directly; `HolderList` seeds its state from the same values
and publishes every change with `history.replaceState` (no router navigation —
the rows on screen were just fetched). `parseHolderListParams` is deliberately
lenient: it reads a URL, so an unusable value drops out instead of throwing at
the Zod boundary and leaving an unexplained empty list. The pre-existing
`?holderTypeId=` deep link still works when `ct` is absent. **A new filter
dimension must be added to both the query keys and `SearchHoldersSchema`, or it
stops surviving navigation.** ADR `2026-08-02-card-list-url-state-and-return.md`.

### Row → holder detail → (edit) → back

1. A row (table) or holder (gallery) navigates to
   `/holders/[code]?from=holders&cq=<current list query>`, and stores the page
   scroll offset under that same query.
2. The detail page's back link is rebuilt by `resolveHolderOrigin`, which
   re-validates `cq` through `sanitizeHolderListQuery` — a parse-then-build round
   trip, so the href can only ever be a holder list query.
3. The Edit link carries the origin onward; saving or cancelling returns to the
   detail with it, so the back link still works. Archiving instead redirects to
   the list itself (`cq` + `flash=holder-archived`) — the holder is gone from it.
4. On return, `HolderList` consumes the stored offset once, and only if the query
   still matches — re-filter before coming back and it opens at the top.

⚠️ The offset is **not** `window.scrollY`: `DashboardShell` scrolls an inner
`<main data-slot="page-scroll">`, so the window offset is permanently 0. Nor is
one assignment enough — the App Router resets the scroll after the navigation
commits. Both are handled by `readPageScroll` / `restorePageScroll`.

### Photo rendering in lists

List surfaces do **not** receive a photo URL. `PhotoRenderer` builds the
`<img src>` itself from `holderPhotoRoute(code, { fieldDefinitionId, updatedAt })`,
so the address is derived from data every response already carries and survives
every client-side refetch. `updatedAt` is the **holder's** (`HolderWithFields
extends Holder`, so it is always in hand) and serialises to `?v=`, which is what
makes a replaced photo appear immediately despite the route's multi-day cache —
ADR `2026-09-08-photo-cache-version-token.md`.

Consequently no producer of a holder destined for a client component signs
anything: they run `stripHolderPhotoKeys` / `stripHolderListPhotoKeys`, and each
photo value — with its `raw.value_text` — becomes a boolean presence flag, so
object keys never reach the browser. That covers the three list producers
(`/holders/page.tsx`, `searchHoldersAction`, `listHoldersAction`) and all three
single-holder actions (`getHolderByCodeAction`, `executeScanWithAutoActionsAction`,
`resumeAutoActionsAction`). ADR `2026-09-08-card-payload-photo-key-redaction.md`.

Both views must pass **the holder's own** `fieldDefinitionId`, not the display
column id: `mergeFieldColumns` collapses same-name fields across holder types, so
the column id belongs to one representative type only and every other holder would
404. Both build a `fieldIdMap` alongside `valueMap` for this.

Before 2026-08-02 the page signed keys server-side while the search action did
not, so photos rendered on load and broke on the first filter change. See ADR
`2026-08-02-card-list-photos-stable-route.md`.

List thumbnails are **static** — both views pass `enlargeable={false}`. The row
owns the click and navigates to the holder detail; a lightbox here swallowed it,
so the photo advertised "Ampliar foto" and then never enlarged. Consequence: the
**Descargar** button lives in the lightbox, so it is holder-detail-only. Thumbnails
are also `loading="lazy"`, because each one costs a photo-route round trip
(session check + `getHolderByCode` + signature) and a 50-row page was firing 50 of
them to paint ~4 visible rows. See `modules/photos.md` → "Photo display".

### Column visibility and hydration

`useHolderColumns` persists the table's visible columns to
`localStorage["columns_<holderTypeId|all>"]`, but adopts them in an effect **after**
mount — never in the `useState` initializer, which runs during the hydration
render. `/holders` is server-rendered, so a render-time read makes the first client
render disagree with the server's HTML the moment a user has saved anything other
than the default first-5 columns: React throws a hydration error and **discards
and regenerates the entire `HolderList` subtree**. The writer is gated on a
`loaded` flag so the initial persist cannot clobber the stored value with the
render-time default.

⚠️ The obvious "simplification" — read `localStorage` in the initializer —
reintroduces this. It is invisible in a fresh session (a first-time visitor's
stored value equals the default) and no test covers it.

### Lifecycle

Status transitions, the lifecycle scan gate and the trash view are in `modules/lifecycle.md`.

## Extension points

- **New Holder view (e.g. kanban)** → add component under `src/components/holders/`, wire into `HolderViewToggle`, extend `HolderListView` + `HOLDER_LIST_PAGE_SIZE` in `list-params.ts`, add a tab in `HolderList`.
- **New searchable dimension** → extend `searchHolders` params + UI in `HolderSearch`, **and** the query keys in `src/lib/holders/list-params.ts` (both directions) plus `SearchHoldersSchema`. If the dimension is shared across holder types, use `getCommonFieldDefinitions` from `fields`.
- **New surface linking to a holder detail** → build the href with `holderDetailHref` and add the origin to `HolderOrigin` + `resolveHolderOrigin`, rather than hand-writing `?from=`.
- **Retune generated codes** (length, attempts) → `src/lib/card-codes/constants.ts` alone. Nothing persisted depends on those values, so there is no migration and no backfill; existing codes keep whatever length they were issued at. A code **format** (prefix, checksum, fixed width) is a different change: it needs a generator alongside `generateNumericCode` and a decision about where the choice is stored — see the ADR's deferred `code_generation` column.

## Module interactions

- Reads from: `holder-types` (schema), `fields` (definitions + rendering), `validations` (scan validation results), `actions` (available actions for a holder), `card-designs` (linked design for preview).
- Writes to: `holders`, `field_values`.
- Owns `executeScanWithAutoActionsAction` and `resumeAutoActionsAction` — the operational scan pipeline. Cross-referenced by `actions` (auto-action execution), `scanning` (input surface), `dashboard` (result display).

## Recent changes

- 2027-01-01 — **Cards became holders («titulares»).** Names only: tables, routes (`/cards` redirects to `/holders`), code and UI text. `card_id` / `card_type_id` stay as
  column names on the five tables that keep theirs. Migration `0023_card_to_holder.sql`, ADR `2027-01-01-card-to-holder-rename.md`.
- 2026-09-08 — A `select` field can hold several options. `HolderForm` needed no change (`useHolderForm` values are `unknown`), but `SelectInput` gained a checkbox-popover variant, `SelectRenderer` renders one chip per selection, and the holder-list text filters now match inside `value_json`. ADR `2026-09-08-multi-select-storage.md`.
- 2026-09-08 — **Photo keys stop leaking, and photo URLs gained a version.** `getHolderByCodeAction` — the manual-action refresh path — was shipping the raw storage object key to the browser: `stripHolderListPhotoKeys` only ever covered the three list producers, and the two scan paths signed via `signScanResultPhotos` while this one did neither. All three single-holder paths now share `stripHolderPhotoKeys`; `signScanResultPhotos` is gone, since ADR `2026-08-25` had already moved `ActiveHolderZone` off reading the value as a URL. `signHolderPhotos` survives only for the design-preview renderer and the external API. Knock-on caught in the same pass: `feed-entries.ts` tested `typeof f.value === "string"` for photo presence, which silently dropped every feed thumbnail once the value became a boolean — it now tests truthiness. Separately, `PhotoRenderer` / `DynamicFieldRenderer` take an `updatedAt` (the holder's) threaded from all three holder views, so a replaced photo busts the browser cache. ADRs `2026-09-08-card-payload-photo-key-redaction.md`, `2026-09-08-photo-cache-version-token.md`.
- 2026-08-28 — **Holder snapshots, read path (A2).** `updateHolderCode` now versions the holder and writes its own `card_edit` row (the code is part of the payload, so a rename was previously folded into whatever event happened next). New pure `diff.ts` (13 unit tests) and `project.ts`, plus server-only `resolve.ts`; `project.ts` is split out of `resolve.ts` because the CLIENT feed builder must import the projection and `resolve.ts` touches the DB. Two shipped tests that asserted an English `NotFoundError` message against the Spanish one were corrected. `/history` and the feed now render frozen values — see those modules. 26 tests added; suite 641/641. ADR `2026-08-28-card-snapshots-read-path.md`.
- 2026-08-28 — **Holder snapshots, write path (A1).** New `holder_snapshots` table plus `holders.current_snapshot_id`; `createHolder` takes a V0 at birth and `updateHolder` snapshots and — only when the content hash actually changed — writes the first `log_type = 'card_edit'` audit row this project has ever had (a manual edit previously left no trace of who changed what, or when). `updateHolder` gained a 4th `executedBy` param, threaded from `requireAdmin()`. New pure `payload.ts` (20 unit tests) + `ensure-snapshot.ts` (one data-modifying CTE) + `source.ts`, the one loader all write paths share — necessary because `HolderWithFields.fields` omits valueless fields and inactive definitions and carries no holder type name, so the payload contract cannot be met from memory. ADR `2026-08-28-card-snapshots-write-path.md`.
- 2026-08-25 — The operational scan pipeline gained a correlation key. `executeScanWithAutoActionsAction` captures the id of the scan row it inserts (`logScanEntry` always returned it; the call simply discarded it), stamps it on every auto-action via `metadataExtra`, and returns it as `ScanWithAutoActionsResult.scanLogId`. `ResumeAutoActionsInput` gained an optional `scanLogId` and stamps the SAME id, so a scan that paused for an override stays one feed entry instead of splitting — the id round-trips through `DashboardView`'"'"'s paused state, because a pause waits on a human and no time window could stitch the rows back together. `HolderDetailClient` takes `presenceActionDefinitionId` and renders that one action as `PresenceControl`. ADR `2026-08-25-feed-grouping-and-scan-correlation.md`.

_Pruned to the 5-entry cap: the holder-list URL-state entry (2026-08-02) lives on
in ADR `2026-08-02-card-list-url-state-and-return.md`, code autogeneration
(2026-08-06) is described above under "Code allocation" and in
`2026-08-06-autogenerated-card-codes.md`, and the holder-type multi-select move
into the Filtros panel (2026-08-15) is visible in `HolderList` itself._
