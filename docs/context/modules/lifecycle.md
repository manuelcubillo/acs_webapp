# Module: lifecycle

**Last verified**: 2026-09-18 @ cc8e85a · **Last feature**: split out of `cards` and `card-types` (no behaviour change)

## Responsibility

The `lifecycle_status` of cards and card types: transitions (only through `src/lib/server/lifecycle/`), the archive cascade from a type to its cards, the scan gate that denies or pauses a scan by status, the trash view, and manual hard delete. The daily retention purge endpoint and its cron entry are documented in `infrastructure`; the retention setting UI in `auth-tenants`.

## Key files

- `src/lib/server/lifecycle/` — lifecycle service: `state-machine.ts` (pure rules), `scan-gate.ts` (pure `resolveLifecycleGate` + `buildLifecycleScanCheck`), `cards.ts`, `card-types.ts`, `retention.ts`.
- `src/lib/actions/lifecycle.ts` — Server Actions: `activate/deactivate/archive/restoreCardAction` (ADMIN), `…CardTypeAction` (MASTER), and the phase-4 hard-delete: `purgeArchivedCardNowAction` / `purgeArchivedCardTypeNowAction` / `emptyTrashAction` (MASTER).
- `src/lib/dal/scopes.ts` — `notArchived` / `onlyArchived` / `archivedViaType` reusable Drizzle scopes.
- `src/lib/server/lifecycle/purge.ts` — Hard-delete primitive (phase 4): `hardDeleteArchivedCard` / `hardDeleteArchivedCardType` / `hardDeleteAllArchived`. Single-statement `DELETE` scoped to tenant + `status='archived'`, relying on the migration-0017 CASCADE chain. No purge audit (logs cascade away). ADR `2026-07-17-card-lifecycle-trash-view.md`.
- `src/components/cards/CardLifecycleControls.tsx` — Activate / deactivate / archive a card (phase 3, ADMIN). Single action in flight, archive confirmed via `ConfirmDialog`, then redirects to the operator's filtered list (`listQuery` + `flash=card-archived`).
- `src/components/shared/ConfirmDialog.tsx` — Reusable confirmation modal on the `Dialog` primitive (`tone: default | destructive`). Used by the lifecycle controls and by trash restores.
- `src/components/shared/ConfirmPhraseDialog.tsx` — Typed-phrase confirmation on `Dialog` (generalized from `DeleteTenantAccountModal`) for irreversible hard-deletes in the trash view. ADR `2026-07-17-card-lifecycle-trash-view.md`.
- `src/components/shared/FlashMessage.tsx` — One-shot `?flash=` confirmation banner on the `Alert` primitive; strips the param via `history.replaceState` and auto-dismisses. ADR `2026-07-17-card-lifecycle-edit-controls.md`.
- `src/app/(dashboard)/archived/page.tsx` — Trash view (ADMIN+; operator redirected). Loads `listArchivedCards` + `listArchivedCardTypes`, computes the purge countdown, renders `ArchivedClient`.
- `src/app/(dashboard)/archived/ArchivedClient.tsx` — Two-tab trash UI (types / cards). Restore (cards admin+master, types master), permanent delete + "Vaciar papelera" (master, typed phrase). Neutral chrome only.
- `src/lib/server/lifecycle/card-types.ts` — `activate/deactivate/archive/restoreCardType`; archive cascades to cards in one CTE.
- `src/components/card-types/CardTypeLifecycleControls.tsx` — Detail-page state controls (phase 3, MASTER): activate / deactivate / archive. Archive confirmation warns how many live cards will cascade, then redirects to `/card-types?flash=type-archived&n=<count>`.

## Data model (relevant subset)

`status` is `lifecycle_status` (`active | inactive | archived | expired`). `expired` is reserved for a future auto-expiry mechanism — nothing sets it, and the lifecycle service treats it exactly like `inactive`. Trash columns are non-null only when `status = 'archived'` (DB CHECK). See the lifecycle section of `foundation/01-architecture.md`.

## Main flows

### Lifecycle (phases 1–2 of 5)

`listCards` / `searchCards` exclude `archived` via the `notArchived` scope; `inactive` and `expired` stay visible. Transitions go through `src/lib/server/lifecycle/cards.ts` — never a direct `db.update(cards).set({ status })`. Each writes a `log_type = 'lifecycle'` audit row in the same CTE.

⚠️ `getCardByCode` is deliberately **unfiltered**: the scan path, the card detail page and the external device API all share it. Archived cards are denied **explicitly** by the phase-2 gate (red, no override), never by a filter here.

### Lifecycle scan gate (phase 2 of 5)

`resolveLifecycleGate(status, allowOverrideOnError)` (`src/lib/server/lifecycle/scan-gate.ts`) is the single verdict for scanning/acting on a card: `allowed` (active) · `requires_override` / `blocked` (inactive/expired, per the tenant flag) · `denied_archived`. It is reused by `executeScanWithAutoActionsAction`, `resumeAutoActionsAction`, `validateBeforeActionAction`, the manual `executeActionAction` (`modules/actions.md`), and the external API. `inactive`/`expired` surface as a synthetic error-level scan check (`buildLifecycleScanCheck`) prepended to `validateScan`, so the existing pause/block/override path handles them; `archived` is a hard denial. The result carries `lifecycleGate` on `ScanWithAutoActionsResult` / `ValidateBeforeActionResult`. The scan is still logged for an archived card (constraint #10). See ADR `2026-07-17-card-lifecycle-scan-behaviour.md`.

### Trash view + hard delete (phase 4 of 5)

`/archived` (ADMIN+; operator redirected) lists archived types and cards via `listArchivedCardTypes` / `listArchivedCards` (`onlyArchived` scope + a LEFT join to `user` for the archiver's name). The page computes each row's purge date on the server with `getEffectiveRetentionDays` + `computePurgeDueAt` / `daysUntilPurge`, keeping the DAL free of a lifecycle dependency.

Restore reuses `restoreCardAction` (admin+master) / `restoreCardTypeAction` (master); a card carrying `archivedViaType` can only be restored via its type (the service blocks the individual restore), so its button is disabled.

**Hard delete** is the project's only physical delete. `src/lib/server/lifecycle/purge.ts` runs a single `DELETE … WHERE id=? AND tenant_id=? AND status='archived'`; the migration-0017 CASCADE chain removes the whole subtree atomically (Neon HTTP has no interactive transactions). The card's photos stay in the bucket until the daily photo cleanup removes them (module `photos`). No audit row is written — the card's `action_logs` cascade away with it. Master-only actions: `purgeArchivedCardNowAction`, `purgeArchivedCardTypeNowAction`, `emptyTrashAction` (the last runs one CTE that deletes archived types + their cascade + remaining individually-archived cards, kept disjoint via `card_type_id NOT IN del_types`). Every hard delete is gated by a typed phrase (`ConfirmPhraseDialog`). See ADR `2026-07-17-card-lifecycle-trash-view.md`.

## Extension points

- **New Card-level status or workflow** → extend the `lifecycle_status` enum, teach `src/lib/server/lifecycle/state-machine.ts` the new transitions (its matrix test will fail until you do), update DAL scopes and UI states.
- **Lifecycle transition** → do NOT add it to `updateCardType`; extend `src/lib/server/lifecycle/card-types.ts` so validation, cascade and audit stay in one place.

## Module interactions

- Used by: `cards` and `card-types` (state controls; list scopes such as `notArchived`), and every scan or action path through `resolveLifecycleGate` (see "Lifecycle scan gate").
- Purge job: `infrastructure` (endpoint, cron). Retention setting: `auth-tenants`.

## Recent changes

- 2026-09-19 — Split out of `modules/cards.md` and `modules/card-types.md`; earlier entries remain there.
