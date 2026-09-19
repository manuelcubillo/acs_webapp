# Open items

One line per item: `- [ ] YYYY-MM-DD · <module> · <what and where>`. When an item is resolved, tick it (`- [x]`), add the commit sha, and move it under «Done». `pnpm docs:check` fails on an undated line. Modules carry no `Open TODOs` section; this file is the only list.

## Open

### Known defects with a remediation packet (audits of 2026-09-18)
- [ ] 2026-09-18 · auth-tenants · `/api/cards/[code]` and `/api/cards/[code]/actions/[actionDefinitionId]/execute` take the tenant from the unauthenticated `x-tenant-id` header (`getTenantFromHeader`, `TODO: API_AUTH`); a holder of one tenant UUID reads every card of that tenant and executes its actions. Interim fix W-33 (needs PLAN Q-2); permanent fix needs per-tenant API keys (design + ADR).
- [ ] 2026-09-18 · auth-tenants · `createTenantAction`, `getTenantAction`, `listTenantsAction`, `updateTenantAction`, `deleteTenantAction` (`src/lib/actions/tenants.ts`) are guarded by `requireAuth()` only: any signed-in user can list, rename or delete any tenant. → W-21
- [ ] 2026-09-18 · auth-tenants · Better Auth accepts `tenantId` from the client on `POST /api/auth/update-user`: the additional field in `src/lib/auth.ts` lacks `input: false`. → W-22
- [ ] 2026-09-18 · fields · `updateFieldDefinition`, `deactivateFieldDefinition`, `hasExistingValues`, `getFieldDefinitionsByCardType` have no tenant predicate; a master of one tenant can edit or deactivate another tenant's fields, including the system presence field. → W-24
- [ ] 2026-09-18 · cards · `createCard` never checks that `cardTypeId` belongs to the caller's tenant. → W-24
- [ ] 2026-09-18 · validations · The five scan-validation DAL functions (create, update, deactivate, reorder, get by card type) have no tenant predicate. → W-25
- [ ] 2026-09-18 · actions · Action-definition create / update / deactivate, `getActionsForCardType`, `getCompatibleFieldsForAction` and `getActionLogs` have no tenant predicate; `is_system` rows are not refused. → W-26
- [ ] 2026-09-18 · actions · `executeAction` loads the action definition by id alone and writes the field value before any tenant check on the card. → W-27
- [ ] 2026-09-18 · dashboard · `setCardTypeSummaryFields` deletes by `card_type_id` alone; `getSummaryFieldsForCardType` reads by it alone. → W-28
- [ ] 2026-09-18 · card-designs · `linkDesignToCardType` and `validateDesignAgainstCardType` never check the card type's tenant. → W-29
- [ ] 2026-09-18 · history · `getFilterableFieldDefinitions` and `getCommonFieldDefinitions` read field definitions of any tenant's card types. → W-30
- [ ] 2026-09-18 · validations · Dead unscoped DAL exports re-exported by the barrel: `setFieldValue`, `getFieldValues`, `deleteFieldValues`, `fieldValueExists` (`src/lib/dal/field-values.ts`) and `getRawScanValidationsByCardType` (`src/lib/dal/scan-validations.ts`). → W-31
- [ ] 2026-09-18 · cards · `src/app/(dashboard)/cards/[code]/page.tsx` hands the `signCardPhotos()` result (15-minute signed URLs) to `CardDetailClient`; ruled a defect on 2026-09-19. → W-32

### Deferred by triage (2026-09-19; see `_work/PLAN.md` §3)
- [ ] 2026-09-19 · auth-tenants · Per-tenant API keys for `/api/cards/*`, replacing `getTenantFromHeader`; needs a design and an ADR.
- [ ] 2026-09-19 · auth-tenants · `submitDepartureFeedbackAction` (`src/lib/actions/account.ts`) updates `departure_feedback` by a client-supplied id; anyone holding a `?fid=` can overwrite another leaver's reason and comment.
- [ ] 2026-09-19 · infrastructure · `requestPhotoUploadUrlAction` (`src/lib/actions/uploads.ts`) never checks that `ownerId` is a card or design of the caller's tenant; the key stays under the caller's own prefix.
- [ ] 2026-09-19 · infrastructure · DAL error messages embed the tenant UUID and `actionHandler` returns them to the client (`DuplicateCodeError`; the `NotFoundError`s of `updateCard` and `getMemberByUserId`).
- [ ] 2026-09-19 · cards · Card UUIDs reach the client (external API `id`; `PhotoInput` passes `cardId` as the upload `ownerId`), contrary to constraint #3; needs a decision on draft-upload owner ids.
- [ ] 2026-09-19 · infrastructure · `src/lib/dal/index.ts` does not re-export `field-value-sql`, `metadata-keys`, `photo-urls` (constraint #23). `photo-urls` imports `@/lib/storage`; check the bundle impact before re-exporting it.
- [ ] 2026-09-19 · validations · `src/lib/validation/rules.ts` keeps the hidden `photo` catalogue entries commented out but deleted the `boolean` and `date` ones, contrary to ADR `2026-09-08-validation-rules-configurator-surface.md`.
- [ ] 2026-09-19 · auth-tenants · Thread `tenantId` into the DAL functions that are safe only by caller (`addFieldDefinition`, `reorderFieldDefinitions`, `getAutoExecuteActions`; listed in `scripts/dal-tenant-check.allow`).
- [ ] 2026-09-19 · auth-tenants · Branded verified card-type ids, so a raw client id cannot reach a child-table DAL function.
- [ ] 2026-09-19 · infrastructure · Denormalise `tenant_id` onto `field_definitions`, `action_definitions`, `scan_validations` (one migration); decision pending (PLAN Q-10).
- [ ] 2026-09-19 · cards · `src/components/cards/CardForm.tsx:23` user-facing text reads "automaticamenteupda"; `MIN_LENGTH` is imported at `:12` and unused.
- [ ] 2026-09-19 · card-types · `ACTION_TYPE_META_DETAIL` (`src/app/(dashboard)/card-types/[id]/page.tsx:75-80`) has no `toggle` entry, so a user-defined toggle action shows the "Incrementar" icon and label.
- [ ] 2026-09-19 · card-types · `UpdateCardTypeSchema` (`src/lib/actions/card-types.ts:75`) still accepts `isActive`, which `updateCardType` ignores.
- [ ] 2026-09-19 · card-types · Comments in `src/components/card-types/WizardStepIndicator.tsx:6` and `src/app/(dashboard)/card-types/new/page.tsx:4` say "4-step"; the wizard has five steps.
- [ ] 2026-09-19 · infrastructure · The `log_type` docblock (`src/lib/db/schema/access-control.ts:154-158`) says `card_edit` is "surfaced NOWHERE yet"; `/history` shows it. `foundation/01-architecture.md` sends readers to these docblocks.
- [ ] 2026-09-19 · cards · The comment at `src/lib/snapshots/capture.ts:4` says four write paths; there are five.
- [ ] 2026-09-19 · validations · Split `modules/validations.md` into form validation and scan validation along the engine boundary.
- [ ] 2026-09-19 · process · Trim existing `Recent changes` entries to at most 3 lines each (the rule binds new entries since W-15).
- [ ] 2026-09-19 · photos · Merge the near-verbatim copies `modules/photos.md` «Photo display» and `modules/cards.md` «Photo rendering in lists».
- [ ] 2026-09-19 · fields · Merge the select-options explanations in `modules/fields.md` «Select options» and `modules/validations.md` «Configuration rules» / «Multi-select arity».
- [ ] 2026-09-19 · process · No module owns the design system (`src/components/ui/`, layer-3 vars in `globals.css`, `ThemeToggle`, the brand provider); a new module needs the maintainer's approval.
- [ ] 2026-09-19 · process · Merge the existing ADRs into arcs (lifecycle, photo addressing, snapshots, URL state, design system, field editor, scan-validation semantics), carrying every alternative.

### From ADR follow-ups
- [ ] 2026-08-02 · lifecycle · `/archived` links to card details without an origin (`src/app/(dashboard)/archived/ArchivedClient.tsx:668`); follow-up of ADR `2026-08-02-card-list-url-state-and-return.md`.
- [ ] 2026-08-02 · photos · The photo route costs one round trip per thumbnail (mitigated by `loading="lazy"`); ADR `2026-08-02-card-list-photos-stable-route.md` names a batch endpoint as the fix if it matters.

### Migrated from module `Open TODOs` / `Future considerations`

- [ ] 2026-04-19 · actions · Atomicity — revisit when/if a transaction-capable driver replaces Neon HTTP, or add a compensating-write strategy.
- [ ] 2026-08-28 · actions · **R3 — insufficient-balance validation for the invitation tenant.** Scan-time `warning` + a real block at `GUEST_ENTRY` riding `allow_override_on_error`, `GUEST_EXIT` never gated. Must gate purchase-mode (R4) cards too — neither model has a floor. Not implementable inside the strategy: the seam sits below where scan results are assembled, and `ActionStrategyContext` carries neither `operatorOverride` nor `allowOverrideOnError`. The gate belongs inside `executeAction`, not per-caller (the external route bypasses caller-level gates). Must **not** use `scan_validations` — that model is a conjunction, the real condition is a sum. See ADR `2026-08-27-invitation-accounting.md`.
- [ ] 2026-08-28 · actions · **Invitation audit trail is incomplete** — `half_spent` / `half_refunded` / `none` log `before_value === after_value`; the real mutation is an unlogged `setFieldValue`. See the same TODO in `history` / `dashboard`.
- [ ] 2026-08-28 · actions · **Possible unlogged writes on the invitation tenant** — the pre-2026-08-27 stub was live code (a name-matched `accesos` branch with a floating `.then()`), not the safe no-op ADR `2026-07-09` claimed.
- [ ] 2026-04-19 · actions · Plugin/handler registry for `executeAction` extensibility (no code tag; design not started).
- [ ] 2026-04-19 · auth-tenants · Finer-grained role checks in some tenant management endpoints (no code tag).
- [ ] 2026-04-27 · card-designs · `TODO: pkpass` — Apple Wallet `.pkpass` generation (see ADR `2026-04-26-card-design-konva.md` deferred section).
- [ ] 2026-08-28 · dashboard, history · **Invitation tenant: entries/exits can render as no-ops.** For `scan_strategy = 'invitation'`, `GUEST_ENTRY` paid with a half-credit and `GUEST_EXIT` (refunding or not) log `before_value === after_value` on `invitations`; the real `HALF_INVITATION` change goes through the unlogged `setFieldValue`. Only `metadata.invitationSettlement` records what happened, and no surface reads it. Fix belongs here, not in the strategy. ADRs `2026-08-27-invitation-accounting.md`, `2026-08-30-invitation-duration-refund.md` (the 2026-08-30 rule change removed `invitationSlot`; it neither helps nor worsens this gap).
- [ ] 2026-04-19 · fields · Select options live inside `validation_rules`. Consider a dedicated `options` jsonb column if the pattern becomes more common.
- [ ] 2026-09-13 · fields · `field_definitions.default_value` is **stored and displayed but never applied**: no card-creation path seeds `useCardForm`'s `initialValues` from it, so configuring a default changes nothing for the operator. `DefaultValueInput` now at least makes the configured value type-correct. Either wire it into `/cards/new` or drop the column.
- [ ] 2026-09-13 · fields · The two select columns are not mutually exclusive at the schema level. Nothing writes both (`mapValueToColumn` always nulls the rest), but a hand-written UPDATE could, and `value_json` would silently win.
- [ ] 2026-08-28 · infrastructure · `CRON_SECRET` is absent from the Vercel project → the daily purge has never run in production. Adding it makes the first run physically delete every archived record past its tenant retention.
- [ ] 2026-08-28 · infrastructure · Production's `__drizzle_migrations` is still empty. Run `pnpm db:journal:sync:prod` before the next `db:migrate:prod`.
- [ ] 2026-08-28 · infrastructure · Migration `0022_card_snapshots.sql` is applied locally (dev + test) but **not to Neon**. It is additive and needs no backfill; it must go out with the code, since `createCard` / `updateCard` / `executeAction` / `logScanEntry` all write the new columns.
- [ ] 2026-08-28 · infrastructure · `S3_BUCKET` can be blank in `.env.prod` (Vercel marks it Sensitive and `vercel env pull` cannot read it back), so `pnpm dev:prod` shows no photos until it is filled in by hand. Re-check after the 2026-09-16 pull.
- [ ] 2026-08-04 · infrastructure · RSC payload carries a serialized node-postgres `Result` (`command`/`rowCount`/`_parsers`/`RowCtor`, rows included), which leaks a photo object key that `stripCardListPhotoKeys` cannot reach — it redacts mapped card data, not driver objects. Observed on `/cards` in dev on 2026-08-02, with the Next dev overlay active; **not verified against a production build**, so whether it is dev-only instrumentation is still open. Predates the 2026-08-02 photo work.
- [ ] 2026-04-29 · infrastructure · Janitor cron for orphaned photo objects (replacement uploads write a new key; the previous one is left for an out-of-band sweep). Would follow the `/api/cron/*` + `vercel.json` pattern established by the purge job. ADR `2026-04-27-photo-storage-r2-minio.md` describes a weekly janitor that was never built.
- [ ] 2026-08-25 · presence · Presence drifts when a passage happens without a scan (tailgating, doors held open). The mitigation is the scheduled auto-close in the follow-up task, not something this phase solves.
- [ ] 2026-08-28 · presence · A bulk close emits one **ungrouped** feed entry per occupant. With `feedRawBudget(n) = min(n*3, 100)` and the display limit counting groups, a close of 30 clears everything else off the dashboard feed. Correlating them under a `bulkCloseId` (the mechanism `metadata.scanLogId` already uses) is the fix if it becomes a problem; deliberately not built.
- [ ] 2026-08-25 · presence · `getPresenceOccupants` orders by `inside_since` ascending (longest inside first) and the page renders that order within each card-type group. No control exposes a different sort; add one only if operators ask.

### From `docs-check.sh` (W-04)
- [ ] 2026-09-19 · card-designs · Key files named `nextDynamic`, which exists nowhere in src (seen in W-04)
- [ ] 2026-09-19 · dashboard · Key files `src/app/(dashboard)/dashboard/page.tsx` named `getTenantById`, which the page no longer calls (token removed). The first parallel batch is `getDashboardSettings` + `getCurrentUserProfile`; the second also runs `getActiveZoneFieldConfig` and `getPresenceActionIdsByCardType`. Re-verify the bullet (seen in W-04)
- [ ] 2026-09-19 · scanning · Key files `src/hooks/useExternalScanner.ts` said `DashboardView` uses the hook; it does not (the `DashboardView.tsx` bullet says so), and the sentence was removed. The hook's consumers are `ScanClient` and `src/components/cards/CardSearch.tsx`; no scanning bullet names `CardSearch` (seen in W-04)
- [ ] 2026-09-19 · infrastructure · prose names missing path `src/middleware.ts` at line 71 — the sentence says the file does not exist, so this is a C13 false positive on a negative claim (seen in W-04)
- [ ] 2026-09-19 · infrastructure · prose names missing path `scripts/pull-neon-db.sh` at line 258 — the 2026-08-26 Recent-changes entry records its deletion (seen in W-04)
- [ ] 2026-09-19 · cards · verify docs-check finding: WARN C2 docs/context/modules/cards.md:14 sessionStorage not found in src/lib/cards/scroll-restore.ts (seen in W-04)
- [ ] 2026-09-19 · cards · verify docs-check finding: WARN C2 docs/context/modules/cards.md:25 excludeSystemFields not found in src/components/cards/CardForm.tsx (seen in W-04)
- [ ] 2026-09-19 · cards · verify docs-check finding: WARN C2 docs/context/modules/cards.md:34 useCardColumns not found in src/components/cards/CardTableView.tsx (seen in W-04)
- [ ] 2026-09-19 · cards · verify docs-check finding: WARN C2 docs/context/modules/cards.md:34 CardColumnSelector not found in src/components/cards/CardTableView.tsx (seen in W-04)
- [ ] 2026-09-19 · cards · verify docs-check finding: WARN C2 docs/context/modules/cards.md:37 value_json not found in src/components/shared/FieldFilterBuilder.tsx (seen in W-04)
- [ ] 2026-09-19 · cards · verify docs-check finding: WARN C2 docs/context/modules/cards.md:37 value_text not found in src/components/shared/FieldFilterBuilder.tsx (seen in W-04)
- [ ] 2026-09-19 · cards · verify docs-check finding: WARN C2 docs/context/modules/cards.md:39 useCardColumns not found in src/components/cards/CardColumnSelector.tsx (seen in W-04)
- [ ] 2026-09-19 · fields · verify docs-check finding: WARN C2 docs/context/modules/fields.md:27 fieldDefinitionId not found in src/components/cards/renderers (seen in W-04)

### Found while executing packets

- [ ] 2026-09-19 · tooling · `scripts/docs-check.sh` C1 and C13 skip every token containing `(`, so no `src/app/(dashboard)/…` route path in a module's Key files (or in prose) is ever existence-checked — the route files are exactly where a moved page would go stale. C2 still runs on those lines because it only requires the first token to exist. Consider exempting `(segment)/` route groups from the `(` exclusion. (seen in W-01)
- [ ] 2026-09-19 · tooling · `scripts/docs-check.sh` C11's pattern matches substrings, so `never` hits "whenever" (e.g. `decisions/2026-09-05-aws-s3-storage-driver.md:43`, `:75` with `--base HEAD~4`). WARN-only, but word boundaries (`(^|[^a-z])never`) would cut the noise. (seen in W-01)
- [ ] 2026-09-19 · tooling · W-02's six-table rule missed 3 of its own required names, so `scripts/dal-tenant-check.ts` goes beyond the packet contract: (1) a function that forwards a parameter to an in-scope DAL function is in scope (`deactivateFieldDefinition`); (2) `actionLogs`, `cardSnapshots`, `cardTypeActiveZoneFields` (denormalised `tenant_id`) require a `tenantId` parameter only (`getActionLogs`); (3) a `get*`/`assert*` loader vouches only for the ids passed with the tenant, else `WARN … <param> used in a predicate without tenantId` (`linkDesignToCardType`, `validateDesignAgainstCardType`). W-34's module text for `dal:check` should describe these rules, not only the six tables. Still unflagged by design: `executeAction`, `createCard` (tenant used for other ids) and the `tenants`-table functions (V-2). (seen in W-02)
- [ ] 2026-09-19 · tooling · `scripts/docs-check.sh` C13 tests the token with its `:line` / `:a-b` suffix still attached, so every `path:NN` reference warns "path not found" although the file exists (5 WARNs on the seed lines of `docs/context/OPEN.md`, e.g. `src/components/cards/CardForm.tsx:23`). Strip a trailing `:[0-9-]+` before the existence test. (seen in W-03)
- [ ] 2026-09-19 · tooling · `scripts/docs-check.ignore` is keyed by (module, identifier), not by line, so ignoring a true cross-reference also silences a later false mention of the same identifier on another bullet of that module. W-04 hit this in `scanning.md`: `DashboardView` was a valid cross-reference at line 16 and a stale claim at line 30. Consider keying entries by line or by bullet path (seen in W-04)
- [ ] 2026-09-19 · process · git's ERE has no `\b` on macOS (git 2.50), so `git grep -E '\b…'` silently matches nothing. The packets use it in W-04 item 3 (declaration search), W-24 and W-26 preconditions ("shows no caller … if one exists, stop"), which would then pass without finding anything. Use `git grep -P` or `-w` without `\b` (seen in W-04)
- [ ] 2026-09-19 · fields · `docs/context/_audit/foundation-drafts/03-glossary.md:51` says `getCommonFieldDefinitions` serves "Cross-type filtering and column selection", but column merging on multi-card-type tables is `mergeFieldColumns` (client-side, no database); the function's one caller is `getCommonFieldDefinitionsAction` (card list + history field filters). W-19 would copy the claim into `foundation/03-glossary.md` (seen in W-07)
- [ ] 2026-09-19 · card-types · The JSDoc of `getCardTypeWithFullSchema` (`src/lib/dal/card-types.ts:110-116`, "field definitions + action definitions") and of `CardTypeWithFullSchema` (`src/lib/dal/types.ts:207`) omit `scanValidations`, which the function returns (seen in W-08)
- [ ] 2026-09-19 · validations · `docs/context/modules/validations.md` Scan validation flow step 1 writes `validateScan(card, scanValidations)`, but the first parameter is the card's enriched field values (`fieldValues: EnrichedFieldValue[]`, `scan-validator.ts:224`); the detail page calls `validateScan(card.fields, svRules)` (`src/app/(dashboard)/cards/[code]/page.tsx:118`) (seen in W-09)

## Done
