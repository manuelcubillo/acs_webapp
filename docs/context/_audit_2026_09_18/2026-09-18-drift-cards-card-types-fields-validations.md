# Drift audit — batch `cards`, `card-types`, `fields`, `validations`

**Date**: 2026-09-18 · **Scope**: Phase 1, read-only · **Git state**: `main` @ `cc8e85a` + uncommitted edits to `docs/ENVIRONMENTS.md`, `package.json`, `scripts/demo/*` (only `ENVIRONMENTS.md` is relevant, see F-3)

Every finding cites lines that were opened and read. Nothing below rests on a filename, a directory listing or a grep hit alone. Code comments were used to locate behaviour, never to establish intent.

---

## 1. Summary table

| Classification  | critical | high | medium | low | total |
| --------------- | -------- | ---- | ------ | --- | ----- |
| `CODE-DEVIATES` | 1        | 0    | 0      | 1   | 2     |
| `AMBIGUOUS`     | 0        | 2    | 0      | 0   | 2     |
| `DOC-STALE`     | 0        | 0    | 2      | 11  | 13    |
| `DOC-PHANTOM`   | 0        | 0    | 1      | 0   | 1     |
| `DOC-ABSENT`    | 0        | 0    | 0      | 3   | 3     |
| **total**       | **1**    | **2**| **3**  | **15** | **21** |

Phase A checklist sizes (discrete verifiable claims extracted before any source was opened):

| Module        | Key files | Data model | Main flows | Ext. points | Interactions | TODOs | Recent changes | ≈ total |
| ------------- | --------- | ---------- | ---------- | ----------- | ------------ | ----- | -------------- | ------- |
| `cards`       | 46        | 5          | 63         | 5           | 3            | 1     | 12             | 135     |
| `card-types`  | 23        | 4          | 10         | 4           | 2            | 1     | 10             | 54      |
| `fields`      | 24        | 18         | 42         | 3           | 2            | 1+3   | 10             | 103     |
| `validations` | 16        | 2          | 26         | 5           | 2            | 1     | 8+3            | 63      |

Overall state in one line each:

- **`cards`** — accurate on every behavioural claim that was checkable; drift is numeric/cosmetic plus Key-files omissions.
- **`card-types`** — accurate; one phantom extension point and one shape misstatement.
- **`fields`** — the most drifted of the four: one wrong file/signature, one wrong call graph, four stale details, and it is one of two docs that hide the critical finding.
- **`validations`** — accurate on engine semantics; Key-files descriptions misattribute two symbols.

---

## 2. Critical and high findings

### F-1 · fields / card-types / validations · CODE-DEVIATES · critical
- Doc: `foundation/02-conventions.md` § DAL ("Every DAL function accepts `tenantId` explicitly as a parameter", line 50); `foundation/04-constraints.md` #1; `CLAUDE.md` § Code conventions. Neither `fields.md` nor `validations.md` nor `card-types.md` mentions tenant scoping of these paths at all.
- Code:
  - `src/lib/actions/card-types.ts:228-250` — `updateFieldDefinitionAction(fieldDefinitionId, input)` and `deactivateFieldDefinitionAction(fieldDefinitionId)` call `requireMaster()` and then the DAL with a bare UUID. Contrast `addFieldDefinitionAction` (line 209) and `reorderFieldDefinitionsAction` (line 263), which do `getCardTypeById(cardTypeId, tenantId)` as an ownership check.
  - `src/lib/dal/field-definitions.ts:120-179` — `updateFieldDefinition(id, data)` / `deactivateFieldDefinition(id)` take no `tenantId` and filter on `id` only.
  - `src/lib/actions/scan-validations.ts:69-143` — all five actions (`getScanValidationsByCardTypeAction`, `createScanValidationAction`, `updateScanValidationAction`, `deactivateScanValidationAction`, `reorderScanValidationsAction`) guard the role and pass the client-supplied `cardTypeId` / `id` straight through; `src/lib/dal/scan-validations.ts:60-260` has no tenant column in any `where`.
  - `src/lib/actions/action-history.ts:150-162` — `getCommonFieldDefinitionsAction(cardTypeIds)` → `src/lib/dal/common-fields.ts:33-56`, which queries `field_definitions` by `card_type_id IN (...)` with no tenant predicate.
- Doc says: every DAL function is tenant-scoped; `tenant_id` always comes from the session.
- Code does: a `master` (or, for the two reads, any `operator`) of tenant A who holds a UUID from tenant B can read tenant B's field definitions / scan-validation rules and messages, and can update, deactivate, create or reorder tenant B's field definitions and scan validations. Nothing in the request carries a tenant, and nothing checks one. Exploitability requires a UUID leak (v4, non-enumerable; the tenant-scoped loaders do not expose foreign ids), so this is a missing defence-in-depth layer rather than an open door — but it is exactly the class of gap constraint #1 exists to rule out, and the sibling actions in the same file show the intended pattern.
- Arbitrating ADR: none. Intent is established by `02-conventions.md:50` and constraint #1.
- Recommended action: treat as a defect; add the ownership pre-check the sibling actions already use (or thread `tenantId` into the DAL). Do not touch the docs. `src/lib/dal/actions.ts:177-256` (`updateActionDefinition`, `deactivateActionDefinition`, `getActionsForCardType`) follows the same shape and should be reviewed in the `actions` batch.
- Confidence: high on the code facts; medium on severity (rubric says tenant isolation → critical; practical exposure is bounded by UUID secrecy).

### F-2 · cards · AMBIGUOUS · high
- Doc: `cards.md` § "Photo rendering in lists" ("no producer of a card destined for a client component signs anything"); `fields.md` § "Photo display" ("only the external API and the card-detail server page (for the design preview) still consume signed URLs, and neither goes through this component"); ADR `2026-09-08-card-payload-photo-key-redaction.md` § Consequences ("A photo value reaching a client component now means 'there is a photo' everywhere, with no path-specific exception to remember").
- Code: `src/app/(dashboard)/cards/[code]/page.tsx:92-95` signs the card (`card = await signCardPhotos(raw)`) and `:236-237` passes that same signed object as `initialCard` to `CardDetailClient` (a `"use client"` component, `src/components/cards/CardDetailClient.tsx:1`). `PhotoRenderer` ignores the URL because `cardCode` + `fieldDefinitionId` are supplied (`CardDetailClient.tsx:197-204`), but the 15-minute bearer URL still crosses the RSC boundary in the serialized props.
- Doc says: after 2026-09-08 a client component only ever receives a boolean presence flag for a photo field.
- Code does: the card-detail page is a fourth single-card producer that ships a signed URL string to a client component. ADR `2026-08-02-card-list-photos-stable-route.md` § Follow-ups already noted the detail's `signCardPhotos` call "now only produces a presence signal and could be dropped"; ADR `2026-09-08` keeps the call for the design-preview renderer (`page.tsx:144-159`, server-side) but does not address the hand-off to the client component.
- Arbitrating ADR: `2026-09-08-card-payload-photo-key-redaction.md` — its Decision is scoped to "every action returning a card to a client component"; a page is not an action, so the ADR does not literally cover this path. Its stated consequence does. Hence AMBIGUOUS rather than CODE-DEVIATES.
- Recommended action: escalate (Q2). My recommendation: treat as a defect — sign only what the design preview needs and pass `stripCardPhotoKeys(raw)` to the client.
- Confidence: high that the URL crosses; medium on whether that was intended.

### F-3 · infrastructure (out of batch; surfaced by the Phase C mandate) · AMBIGUOUS · high
- Doc: ADR `2026-09-05-aws-s3-storage-driver.md` § Decision ("**Production stays on R2.** This ADR ships the driver, not a migration") and § Alternatives 5 ("dead weight while production remains on R2"); `foundation/04-constraints.md` #25 ("`r2` (Cloudflare R2, the production driver today)"); `modules/infrastructure.md` Recent changes 2026-09-05 ("**Production stays on R2**"); committed `docs/ENVIRONMENTS.md:236-238` (Vercel column `✅ r2`; "Producción usa `r2` hoy"); ADR `2026-04-27-photo-storage-r2-minio.md` § Decision ("Cloudflare R2 in production").
- Code / repo evidence: commit `9493a71` — the commit that added the S3 driver and the 2026-09-05 ADR — is titled "feat: AWS S3 as a third storage driver, **and migrate production to it**". The uncommitted working-tree diff of `docs/ENVIRONMENTS.md` changes both "Producción" rows from "R2 real" to "S3 real" and adds: "`.env.prod` se quedó en `r2` tras la migración a S3 del 2026-09-05 y se corrigió el 2026-09-16 con `npx vercel env pull`". The production driver itself cannot be read from the repository (it is a Vercel env var).
- Doc says: production photo storage is R2; S3 is a shipped-but-unused option.
- Repo says: production was migrated to S3 on 2026-09-05 and a local env file lagged behind until 2026-09-16 — which is the concrete failure the docs would cause (`pnpm push:photos` targeting the wrong bucket).
- Arbitrating ADR: `2026-09-05` says R2; the commit that introduced it says S3. No superseding ADR exists for the 2026-04-27 "R2 in production" decision.
- Recommended action: escalate (Q1). If production is on S3: a short ADR superseding the "R2 in production" clause of `2026-04-27` and correcting `2026-09-05`, then fix constraint #25, `infrastructure.md`, and commit the `ENVIRONMENTS.md` edit.
- Confidence: high that the docs and the commit contradict each other; the ground truth is outside the repo.

---

## 3. All remaining findings

| ID | Module | Class | Sev | Doc § | Code | Doc says → code does | ADR | Action | Conf. |
| -- | ------ | ----- | --- | ----- | ---- | -------------------- | --- | ------ | ----- |
| F-4 | fields | DOC-STALE | medium | Key files, 1st bullet | `src/lib/dal/common-fields.ts:33-35`; `src/lib/dal/field-definitions.ts` (whole file, no such export); `src/lib/dal/index.ts:15,26` | "`src/lib/dal/field-definitions.ts` — CRUD + `getCommonFieldDefinitions(tenantId, cardTypeIds[])`" → the function lives in `common-fields.ts`, signature `(cardTypeIds: string[])`, no `tenantId`. The same doc's "Shared fields" section and `01-architecture.md` §9 give the right file. The missing `tenantId` is F-1. | none (file location is not an intent question) | Fix the bullet in Phase 2; keep the signature question inside F-1. | high |
| F-5 | fields | DOC-STALE | medium | Shared fields across card types → "Used by" | `src/components/cards/CardList.tsx:102-105` + `src/components/cards/mergeFieldColumns.ts:17-35`; `src/lib/actions/action-history.ts:150-162`; callers `CardList.tsx:151`, `src/components/history/HistoryFieldFilters.tsx:41`; no other caller of `getCommonFieldDefinitions(` in `src/` | "Used by: column selection on multi-card-type table views … summary field configuration in dashboard settings" → column merging is `mergeFieldColumns` (client-side, no DB); the only consumer of `getCommonFieldDefinitions` is `getCommonFieldDefinitionsAction`, used by the card-list and history filter builders. Dashboard settings does not call it. | none | Rewrite the "Used by" list; add `mergeFieldColumns.ts` to Key files (see F-18). | high |
| F-6 | card-types | DOC-PHANTOM | medium | Extension points, last bullet | `src/hooks/useCardTypeWizard.ts:215-218` (`canAdvance`), whole file (no `validate`) | "extend `useCardTypeWizard.validate()` (draft-level)" → no such function; step gating is the inline `canAdvance` expression, which only checks `basicInfo.name`. | none | Replace with `canAdvance`, or state that per-step validation does not exist. | high |
| F-7 | fields | DOC-STALE | low | Key files, `renderers/` bullet | `src/components/shared/PhotoRenderer.tsx:1`; `src/components/cards/renderers/` (no `PhotoRenderer.tsx`); `src/components/cards/DynamicFieldRenderer.tsx:8` | "`src/components/cards/renderers/` — … `PhotoRenderer` (…)" → moved to `src/components/shared/` by ADR `2026-08-25`. | `2026-08-25-active-card-zone-stable-photo-route.md` (supports code) | Move the bullet. | high |
| F-8 | fields | DOC-STALE | low | Data model → `field_definitions` table | `src/lib/db/schema/access-control.ts:310` (`text("default_value")`); `src/lib/actions/card-types.ts:62` (`z.string().nullable()`) | "`default_value` \| jsonb" → `text`. The same doc's Future considerations and `DefaultValueInput.tsx:15-21` say text. | none | Fix the table cell. | high |
| F-9 | fields | DOC-STALE | low | Key files, `ValidationRulesEditor` bullet | `src/lib/validation/rules.ts:215,241,256-271`; `src/components/card-types/fields/ValidationRulesEditor.tsx:178-182` | "returns `null` when a type has none (today: `select`)" → today `boolean`, `photo` and `select` all have an empty configurator catalogue; `validations.md` says so. | `2026-09-08-validation-rules-configurator-surface.md` (supports code) | Update the parenthetical. | high |
| F-10 | fields | DOC-STALE | low | Main flows → Photo upload, step 9 | `src/app/(dashboard)/cards/[code]/edit/page.tsx:105-108` (`buildPhotoReadUrlMap` → `PhotoInput.initialReadUrl`); `CardDetailClient.tsx:197-204` (route mode) | "On render (server component), `signCardPhotos` / `buildPhotoReadUrlMap` mints fresh 15-minute signed URLs before passing to client renderers" → only the edit-form preview still consumes a signed URL; every renderer uses the route. Contradicts the doc's own "Photo display". (The detail-page hand-off is F-2.) | `2026-08-02-card-list-photos-stable-route.md`, `2026-09-08-card-payload-photo-key-redaction.md` (support code) | Reduce step 9 to the edit-form preview. | high |
| F-11 | fields | DOC-STALE | low | Select options → "Consumers:" | `src/components/card-types/fields/FieldEditor.tsx:129,302,311-316` (calls `getSelectOptions`, passes props); `SelectOptionsEditor.tsx:62-67` (props only); `validators.ts:318,344`; `ReviewStep.tsx:154`; `FieldList.tsx:104`; `card-types/[id]/page.tsx:266-268` | "Consumers: `SelectInput`, `FieldFilterBuilder`, `validateAllowMultiple`, `SelectOptionsEditor`" → `SelectOptionsEditor` never reads the rule (its parent does); `validateOptions`, `ReviewStep`, `FieldList`, the detail page and `FieldEditor` are missing. | none | Rewrite the consumer list, or replace it with "grep `getSelectOptions`". | high |
| F-12 | validations | DOC-STALE | low | Key files, `types.ts` bullet | `src/lib/validation/scan-validator.ts:40-71`; `src/lib/validation/types.ts:77-92` | "`types.ts` — Rule definitions, result types, `ScanValidationResult`" → `ScanValidationResult` / `ScanValidationCheck` live in `scan-validator.ts`; `types.ts` holds `ValidationResult` (form engine) only. | none | Fix the bullet. | high |
| F-13 | validations | DOC-STALE | low | Key files, `dal/scan-validations.ts` bullet | `src/lib/dal/scan-validations.ts:60-282` (six exports, no `validateScan`); `src/lib/validation/scan-validator.ts:224` | "`src/lib/dal/scan-validations.ts` — `getScanValidationsByCardType`, `validateScan`" → `validateScan` is in the pure engine; the DAL owns CRUD + `RULE_FIELD_TYPE_MAP` / `assertRuleCompatible` (lines 29-44), which the doc's Extension points reference but Key files do not. | none | Fix the bullet. | high |
| F-14 | validations | CODE-DEVIATES | low | Supported rules → "Hidden ≠ deleted" | `src/lib/validation/rules.ts:207-215` (`boolean: []`, comment only), `:232-241` (`date` — comment only), `:256-271` (`photo` — entries commented out) | ADR: "The catalogue entries stay in the file, commented out, under a `⚠️ HIDDEN ON PURPOSE` block". Doc repeats it. → true for `photo` only; the `boolean` and `date` entries were deleted, so "Re-add the entry below" points at nothing. The substantive decision (validators + `DEFAULT_MESSAGES` retained, `validators.ts:358-375`, `messages.ts:24-41`) holds and is pinned by `field-configuration-rules.test.ts:87-98`. | `2026-09-08-validation-rules-configurator-surface.md` (supports doc) | Cosmetic defect; either restore the commented entries or amend the ADR by a follow-up. Not a doc change. | high |
| F-15 | card-types | DOC-STALE | low | Main flows → Detail view | `src/lib/dal/card-types.ts:118-131`; `src/lib/dal/types.ts:202-210` | "returns `{ cardType, fieldDefinitions, actionDefinitions, scanValidations }`" → the card-type columns are spread at top level (`CardTypeWithFullSchema extends CardType`); there is no `cardType` key. | none | Fix the shape. | high |
| F-16 | cards | DOC-STALE | low | Main flows → Search (also `01-architecture.md` §10) | `src/lib/actions/cards.ts:98-103`; `src/lib/dal/types.ts:815-819`; `src/lib/navigation/query-codec.ts:28-33` | "same 14 operators" → 15 (`contains, starts_with, equals_text, eq, gt, lt, gte, lte, between, is_true, is_false, date_eq, date_before, date_after, date_between`). The doc's own parenthetical lists 15. | none | Fix the count in both files. | high |
| F-17 | cards | DOC-STALE | low | Main flows → Card snapshots (write path), ¶ "A snapshot cannot be built…" | `cards.md:123` ("Five write paths") vs `cards.md:148` ("shared by all four paths"); `src/lib/dal/cards.ts:623` (`updateCardCode` is the fifth) | Internal contradiction: four vs five. Five is right since ADR `2026-08-28-card-snapshots-read-path`. (`src/lib/snapshots/capture.ts:4` also says four — code comment, not a doc finding.) | `2026-08-28-card-snapshots-read-path.md` | Change "four" to "five". | high |
| F-18 | cards | DOC-ABSENT | low | Key files | `src/lib/actions/cards.ts:646-653` (`getCardByIdAction`), `:754-774` (`deleteCardAction` is a deprecated wrapper over `deactivateCard`); `src/components/shared/CardStatusBadge.tsx`; `src/components/cards/mergeFieldColumns.ts`; `src/lib/cards/lifecycle-labels.ts`; `src/lib/dal/photo-urls.ts:52-73` (`stripCardPhotoKeys`, the redaction the doc's "Photo rendering" section relies on); `src/lib/snapshots/__tests__/{ensure-snapshot,read-path,resolve,write-path}.integration.test.ts` | Six files / one deprecation the module depends on or describes in prose are absent from Key files. | none | Add them in Phase 2. | high |
| F-19 | card-types | DOC-ABSENT | low | Key files → `ScanValidationsStep`, `ActionsStep` | `src/components/card-types/CardTypeWizard.tsx:69-70,127-134` (only `addScanValidation` / `removeScanValidation` wired; `updateScanValidation` / `reorderScanValidations` exist on the hook, `useCardTypeWizard.ts:318-341`, but are never called); `ActionsStep.tsx:174` (action type locked once created), `:372` (target field locked) | The wizard cannot edit or reorder an existing scan validation (delete + re-add only), and an action's type and target field are immutable after creation. Neither limit is documented. | none | Document both limits under Main flows → Edit. | high |
| F-20 | validations | DOC-STALE | low | Main flows → Scan validation, step 5 | `src/components/cards/CardDetailClient.tsx:81-93`; `src/lib/actions/cards.ts:156-171` | "client re-evaluates … handled in `CardActions` / `ActiveCardZone` callbacks" → on the detail page `CardActions` only fires `onActionExecuted`; `CardDetailClient.refreshCard` calls `getCardByCodeAction`, which re-runs `validateScan` server-side and returns the result. (`ActiveCardZone` not verified — out of batch.) | none | Attribute to `CardDetailClient` → `getCardByCodeAction`. | high |
| F-21 | validations | DOC-ABSENT | low | Key files | `src/lib/dal/scan-validations.ts:269-282` (`getRawScanValidationsByCardType` — zero callers in `src/`, its docblock claims use inside `executeAction`); `src/lib/validation/__tests__/engine.test.ts` (71 cases), `select-options.test.ts` (10 cases) | A dead DAL export and two of the five test files are unlisted; the doc lists three test files as if exhaustive. | none | List the tests; flag the dead export for the `actions` batch or removal. | high |

---

## 4. ADR audit

Scope: the 31 ADRs whose `Modules affected` includes a batch module, plus `2026-09-05-aws-s3-storage-driver.md` (needed for the status check the task mandated). All 32 carry `Status: accepted`; none is marked superseded or absorbed.

### 4.1 Per-ADR verdict

Legend — **Status**: accurate / inaccurate. **Absorbed**: whether the decision is now uncontested behaviour fully described in a module (→ propose `absorbed` + owner). **Code**: contradicted by code? **Routed**: referenced directly from `INDEX.md` → module that should absorb it.

| ADR | Status | Absorbed → owner | Code | Routed → absorb into |
| --- | ------ | ---------------- | ---- | -------------------- |
| `2026-03-20-operational-vs-informational` | accurate | no — a standing invariant (constraint #10); keep | honoured (`cards/[code]/page.tsx` logs nothing; `actions/cards.ts:156-171`) | not routed |
| `2026-04-26-card-design-konva` | accurate (batch side only: `CardTypeLinkedDesigns` exists) | out of batch (`card-designs`) | not verified beyond the card-type slot | not routed |
| `2026-04-27-photo-storage-r2-minio` | **inaccurate** — "R2 in production" reversed per F-3; "reads use signed GETs embedded in the page payload" superseded in practice by the stable-route arc (`07-17`, `08-02`, `08-25`, `09-08`); "out-of-band janitor … runs weekly" has no implementation (`scripts/`, `src/` — no match; `ENVIRONMENTS.md:355-359` documents orphans as tolerated) | partially (interface, presigned PUT, key layout, tenant prefix → `infrastructure`) | yes, three clauses | not routed |
| `2026-06-06-design-system-tokens` | accurate | yes → `foundation/02-conventions.md` + constraints #17-#20 already restate every rule | honoured in batch components (spot-checked `CardActions`, `ScanAlerts`, `FieldList`) | **routed** ("Design system…") → no module owns it; see §5.3 |
| `2026-06-06-adopt-shadcn-ui` | accurate | yes → constraint #16 / `02-conventions` | honoured | **routed** ("shadcn primitive…") → same |
| `2026-06-06-dashboard-rebuild` | accurate (batch side: "cards (presentation)") | yes — migration complete; nothing left to decide | — | not routed |
| `2026-06-07-phase3-inline-style-migration` | accurate | yes — migration complete; the "data-driven exceptions" list is not exhaustive (`FieldList.tsx:91-96` predates it and is absent; `SelectOptionsEditor.tsx:110-115`, `PhotoUploader.tsx:197-201` since) | list incomplete, principle honoured | not routed |
| `2026-07-17-card-lifecycle-archiving` | accurate | yes → `cards.md` §Lifecycle + `card-types.md` + `01-architecture.md` §1b already carry all of it | honoured (`0017` CASCADE flips; CTEs in `server/lifecycle/*`) | **routed** ("Archive, trash…") → `cards` (or a lifecycle module, §5.1) |
| `2026-07-17-card-lifecycle-edit-controls` | accurate | yes → `cards.md` / `card-types.md` describe placement and `FlashMessage` fully | honoured | **routed** → `cards` + `card-types` |
| `2026-07-17-card-lifecycle-scan-behaviour` | accurate | yes → `cards.md` §"Lifecycle scan gate" | honoured (`scan-gate.ts`; four consumers verified) | **routed** → `cards` |
| `2026-07-17-card-lifecycle-trash-view` | accurate | yes → `cards.md` §"Trash view + hard delete" | honoured (`purge.ts:141-170`; `ArchivedClient`) | **routed** → `cards` |
| `2026-07-18-card-lifecycle-purge-job` | accurate | yes → `infrastructure` (cron) + `auth-tenants` (settings) | honoured (`purge.ts:229-309`; `vercel.json:3-6`) | **routed** (two rows) → `infrastructure`, `auth-tenants` |
| `2026-07-19-webcam-capture-and-crop` | accurate | yes → `fields.md` §Photo upload / download | honoured (`ImageCropDialog`, `PhotoInput`, `keys.ts:70-82`) | not routed |
| `2026-08-02-card-list-url-state-and-return` | accurate; Follow-up ("`/archived` links without an origin") still open (`ArchivedClient.tsx:668`) | yes → `cards.md` §"View state in the URL" + "Row → detail → back" | honoured | not routed |
| `2026-08-02-card-list-photos-stable-route` | accurate; its Follow-up about the detail's `signCardPhotos` is F-2 | yes → `cards.md` / `fields.md` | honoured for lists | not routed |
| `2026-08-02-history-url-state-and-return` | accurate (cards side: `return-origin.ts:86,94`) | out of batch (`history`) | — | not routed |
| `2026-08-04-active-card-summary-grid` | not verified (dashboard) | out of batch | — | routed → `dashboard` |
| `2026-08-06-autogenerated-card-codes` | accurate | yes → `cards.md` §"Code assignment" is a complete restatement | honoured (`card-codes/*`, `cards.ts:202-213,250-299`) | not routed |
| `2026-08-06-card-design-export-size` | not verified (card-designs); cards side: `page.tsx:208-209` forwards cm | out of batch | — | not routed |
| `2026-08-15-scan-validation-empty-optional-fields` | accurate | yes → `validations.md` §"Empty values" | honoured (`scan-validator.ts:132-134,242-256`; `dal:485`) | not routed |
| `2026-08-24-presence-control` | accurate (batch side) | partially → `presence.md` (out of batch) + `card-types.md` / `fields.md` carry their slices | honoured (`provisioning.ts`; wizard; `edit/page.tsx:98-103`) | **routed** ("System field…") → `presence` + `fields` |
| `2026-08-25-active-card-zone-stable-photo-route` | accurate for the `PhotoRenderer` move | yes → `fields.md` §Photo display | move honoured; `ActiveCardZone` not verified | not routed |
| `2026-08-25-feed-grouping-and-scan-correlation` | accurate (cards side: `scanLogId` round trip, `actions/cards.ts:219-223,499-501`) | out of batch (`dashboard`) | — | routed → `dashboard` |
| `2026-08-28-card-snapshots-write-path` | accurate; its "`updateCardCode` does not snapshot" clause is superseded by the read-path ADR (not marked) | partially → `cards.md` restates mechanism; rationale (hash dedupe, no SCD2, GDPR posture) is ADR-only by nature | honoured | **routed** ("Card snapshot…") → `cards` |
| `2026-08-28-card-snapshots-read-path` | accurate | partially → `cards.md` + `history` | honoured (`diff.ts`, `project.ts`, `resolve.ts`) | routed → `history` |
| `2026-08-29-inclusive-date-scan-validations` | accurate | yes → `validations.md` §"Inclusive dates" | honoured (`scan-validator.ts:183-194`; tests `:295-334`) | not routed |
| `2026-09-05-aws-s3-storage-driver` | **inaccurate** ("Production stays on R2") per F-3 | no (infrastructure) | driver honoured (`storage/index.ts:30-48`) | not routed |
| `2026-09-08-card-payload-photo-key-redaction` | accurate for the three actions | yes → `cards.md` §"Photo rendering in lists" | F-2 (page path) | not routed |
| `2026-09-08-validation-rules-configurator-surface` | accurate on substance | yes → `validations.md` §"Hidden ≠ deleted" | F-14 (cosmetic) | not routed |
| `2026-09-08-photo-cache-version-token` | accurate | yes → `fields.md` §Photo display + `infrastructure` | honoured (`route.ts:64-84`; `photo-routes.ts:66-99`) | not routed |
| `2026-09-08-multi-select-storage` | accurate | yes → `fields.md` + `validations.md` | honoured (`field-values.ts:71-89,141-142`; `validators.ts:313-348`; `payload.ts:158-164`; `diff.ts:86-92`; `field-value-sql.ts`) | not routed |
| `2026-09-08-select-options-are-configuration` | accurate | yes → `fields.md` §"Select options" + `validations.md` | honoured (`rules.ts:70-73,311-315`; `FieldEditor.tsx:127,310-332`) | not routed |

### 4.2 Consolidation candidates (grouping only — no files written)

Each proposed arc keeps every phase as its own section with its `Alternatives considered` carried over verbatim; the count of alternatives to preserve is given so nothing is lost in the merge.

| Arc | ADRs (in order) | Alternatives to carry | Note |
| --- | --------------- | --------------------- | ---- |
| **A · Card lifecycle** | `07-17-archiving` (5) → `07-17-scan-behaviour` (4) → `07-17-edit-controls` (3) → `07-17-trash-view` (4) → `07-18-purge-job` (4) | 20 | Five phases of one feature, all shipped within two days; `INDEX.md` already treats them as one arc. |
| **B · Photo addressing** | `07-17-stable-photo-routes` (not read; must be included) → `08-02-card-list-photos` (3) → `08-25-active-card-zone` (1) → `09-08-photo-key-redaction` (2) → `09-08-cache-version-token` (3) | ≥ 9 | One decision ("address by route, never by key or signed URL") reached in four steps. Keep `04-27-photo-storage` (5), `07-19-webcam-crop` (3) and `09-05-aws-s3` (5) as a separate **storage** arc; `04-27` needs a superseding note first (F-3). |
| **C · Card snapshots** | `08-28-write-path` (8) → `08-28-read-path` (4) | 12 | Written as A1/A2 of one design; the read-path ADR already supersedes one write-path clause. |
| **D · List state in the URL** | `08-02-history-url-state` (4) → `08-02-card-list-url-state` (4) | 8 | Second ADR says "apply the same mechanism, and share its parts". |
| **E · Design system** | `06-06-tokens` (5) → `06-06-shadcn` (4) → `06-06-dashboard-rebuild` (4) → `06-07-phase3` (3) | 16 | Phases 1–3 of one migration, now complete. |
| **F · Field editor / select** | `09-08-select-options-are-configuration` (4) → `09-08-validation-rules-configurator-surface` (4) → `09-08-multi-select-storage` (4) | 12 | Same day, same surface, each cites the others. |
| **G · Scan-validation semantics** | `08-15-empty-optional` (3), `08-29-inclusive-dates` (2) | 5 | Two independent decisions on the same engine; group only if the folder count is the concern. |

Standalone, keep as-is: `03-20-operational-vs-informational`, `04-26-card-design-konva`, `08-06-autogenerated-card-codes`, `08-06-card-design-export-size`, `08-04-active-card-summary-grid`, `08-24-presence-control`, `08-25-feed-grouping`.

### 4.3 Routing dependency (`INDEX.md` rows that point at an ADR file)

| INDEX row | ADR | Module that already holds (or should hold) the content |
| --------- | --- | ------------------------------------------------------ |
| Archive, trash, restore, lifecycle, retention, purge | `07-17-archiving` | `cards` §Lifecycle + `card-types`; or a lifecycle module (§5.1) |
| Retention settings UI | `07-18-purge-job` | `auth-tenants` (out of batch) |
| Purge job, cron endpoint | `07-18-purge-job` | `infrastructure` |
| Scan/action behaviour by card status | `07-17-scan-behaviour` | `cards` §"Lifecycle scan gate" (already complete) |
| Status controls in edit | `07-17-edit-controls` | `cards` + `card-types` (already complete) |
| Trash view, archived list | `07-17-trash-view` | `cards` §"Trash view + hard delete" (already complete) |
| System field / system action | `08-24-presence-control` | `presence` + `fields` (`is_system`, `system.ts` already documented) |
| Card snapshot, frozen card state | `08-28-write-path` | `cards` §"Card snapshots (write path)" (mechanism complete; keep the ADR for rationale) |
| History Detail column / feed shows wrong value | `08-28-read-path` | `history`, `dashboard` (out of batch) |
| Feed grouping, `scanLogId` | `08-25-feed-grouping` | `dashboard` (out of batch) |
| Last-scanned-card panel | `08-04-active-card-summary-grid` | `dashboard` (out of batch) |
| Invitation accounting | `08-30-invitation-duration-refund` | `actions` (out of batch) |
| Which database a command hits | `08-26-environment-topology` | `infrastructure` + `docs/ENVIRONMENTS.md` (out of batch) |
| Design system, tokens, theming | `06-06-tokens`, `06-06-shadcn` | no module owns the design system; the rules live in `02-conventions` / constraints #16-#20 and `CLAUDE.md`. A home is missing (§5.3). |
| shadcn primitive | `06-06-shadcn` | same |

Every in-batch row except the two design-system rows can already point at a module today; the module text is complete enough that the ADR adds rationale, not specification.

---

## 5. Structural findings

### 5.1 Size discipline

`UPDATE-PROTOCOL.md` § Token-cost hygiene: "If a module grows past ~4 KB, propose splitting it."

| Module | Bytes | × 4 KB | ≈ tokens |
| ------ | ----- | ------ | -------- |
| `cards.md` | 34,571 | 8.4 | ~9,000 |
| `fields.md` | 23,225 | 5.7 | ~6,000 |
| `validations.md` | 15,210 | 3.7 | ~3,900 |
| `card-types.md` | 10,197 | 2.5 | ~2,600 |

All four are over budget; every module in the tree is (smallest: 10 KB). A typical INDEX route loads 2–4 modules, so "~2.5k tokens per task" in `CLAUDE.md` is off by an order of magnitude for any card task (`cards` + `fields` alone ≈ 15k).

Proposed splits along real seams (directory boundaries and ownership, not halves):

- **`cards.md`** → three files.
  - `cards` — form, create/edit, code assignment, detail page, search: `src/lib/cards/`, `src/lib/card-codes/`, `src/lib/navigation/`, `src/components/cards/`, `src/hooks/useCard*`, `src/lib/dal/cards.ts`, `src/lib/actions/cards.ts` (minus lifecycle actions).
  - `card-snapshots` — `src/lib/snapshots/` end to end (write path table, read path, payload contract). Today this content is duplicated three ways (§5.2).
  - `lifecycle` — `src/lib/server/lifecycle/`, `src/lib/actions/lifecycle.ts`, `src/lib/dal/scopes.ts`, `/archived`, `CardLifecycleControls` + `CardTypeLifecycleControls`, the five-phase arc. Currently split across `cards.md` (phases 1–4), `card-types.md` (type side), `01-architecture.md` §1b and `auth-tenants`/`infrastructure` (phase 5), with no single owner.
- **`fields.md`** → two files.
  - `fields` — definitions, values, storage dispatch, renderers/inputs, select configuration, `system.ts`.
  - `photos` — upload pipeline (`PhotoUploader`, `uploads.ts`, `src/lib/images/`), capture/crop, `PhotoRenderer` + `cardPhotoRoute`, download naming, redaction (`photo-urls.ts`). Today this is spread over `fields.md`, `cards.md`, `infrastructure.md` and `dashboard.md`, and the F-2 gap sits exactly on that seam.
- **`validations.md`** → two files at the engine boundary already present in code: `form-validation` (`rules.ts`, `validators.ts`, `engine.ts`, `messages.ts`, `ValidationRulesEditor`) and `scan-validation` (`scan-rules.ts`, `scan-validator.ts`, `dal/scan-validations.ts`, `ScanValidationsStep`, `ScanAlerts`, the lifecycle synthetic-check channel). ~7 KB each.
- **`card-types.md`** — leave; it shrinks further once the type-lifecycle paragraphs move to `lifecycle`.

Threshold: 4 KB (~1k tokens) is not a realistic target for a module that must carry Key files with one-line descriptions. Recommend raising the soft cap to **12 KB** (~3k tokens) and pairing it with two rules that the current docs violate: rationale ("why") belongs in the ADR, the module states the rule and cites it; and `Recent changes` entries are one to three lines, not the ~1 KB paragraphs `cards.md` and `fields.md` carry today.

### 5.2 Duplication

- **`01-architecture.md` §1 vs `src/lib/db/schema/access-control.ts`.** The schema file is 50 KB of Drizzle plus docblocks that already carry every rationale the doc repeats (`CASCADE` vs `SET NULL` choices at `:252-262,387-408,547-557,773-779`; the trigger at `:470-480`; `expired` reserved at `:91-113`). The §1 table restates columns and purposes and has already drifted once (its `log_type` note at `:41-42` still says `card_edit` is excluded from `/history` "temporarily", while §10 of the same file says all four types are shown). Recommend: §1 becomes a table-to-module pointer plus the non-obvious invariants only (shared `lifecycle_status` enum with a CHECK on `card_types`; `card_snapshots.card_id` CASCADE by GDPR decision; trigger-maintained `field_values.updated_at`; the two metadata naming conventions).
- **Card snapshots, three copies.** `01-architecture.md` §9c (~1.2 KB), `cards.md` §"Card snapshots (write path)" + "(read path)" (~2.5 KB), and the two ADRs (25 KB). Same write-path table, same "cannot be built from what a caller holds" argument, same "must not delete the fallback" warning.
- **Lifecycle, four copies.** `01-architecture.md` §1b, `cards.md` (three sections), `card-types.md` (Key files + Recent changes), five ADRs.
- **Photo display, two near-verbatim copies.** `fields.md` §"Photo display" and `cards.md` §"Photo rendering in lists" both explain the route, the `?v=` token, the lightbox opt-out, the lazy-loading N+1 mitigation and the `fieldIdMap` requirement.
- **Select-options split, two copies.** `fields.md` §"Select options — configuration, not validation" and `validations.md` §"Configuration rules" + "Multi-select arity" explain `FIELD_CONFIGURATION_RULES` and the arity placement twice; `card-types.md` Recent changes restates it a third time while disclaiming ownership.
- **`field_definitions` columns, three copies.** `fields.md` table, `01-architecture.md` §1 row, schema docblocks.

### 5.3 Undocumented domains (evidenced in this batch)

- **Tenant-scoping model of Server Actions.** No document states which actions perform an ownership check and which rely on the DAL's tenant predicate — or, as F-1 shows, on nothing. `02-conventions.md:50` states the rule; nothing records the exceptions.
- **Photo pipeline** has no owner (see 5.1); the storage ADR (`04-27`) is the closest thing to a spec and is partly reversed.
- **Lifecycle service** (`src/lib/server/lifecycle/`, 12 KB of purge logic alone) has no owner module; `INDEX.md` routes it to an ADR.
- **Card-type wizard limits** (F-19): what the wizard cannot edit is nowhere.
- **Design system** rules are in constraints and `CLAUDE.md` but no module lists `src/components/ui/`, `globals.css` layer-3 vars (`--photo-thumbnail-size`, `--field-editor-width`, `--sidebar-width`), `ThemeToggle`, or the brand provider — `INDEX.md` routes to two ADRs instead.

### 5.4 Protocol adherence

| Section | cards | card-types | fields | validations |
| ------- | ----- | ---------- | ------ | ----------- |
| `Last updated` | 2026-09-08 ✓ | 2026-09-08 ✓ | 2026-09-08 ✓ | 2026-09-08 ✓ |
| `Last feature` | ✓ | ✓ | ✓ | ✓ |
| `Key files` | ✓ (46; omissions F-18) | ✓ (23) | ✓ (18; errors F-4, F-7) | ✓ (16; errors F-12, F-13, F-21) |
| `Data model` | ✓ | ✓ | ✓ (F-8) | ✓ |
| `Main flows` | ✓ (15 sub-sections) | ✓ | ✓ | ✓ |
| `Extension points` | ✓ | ✓ (F-6) | ✓ | ✓ |
| `Module interactions` | ✓ | ✓ | ✓ | ✓ |
| `Open TODOs` | "None" | "None" | "None" | "None" |
| `Recent changes` ≤ 5 | 5 ✓ (with prune note) | 5 ✓ | 5 ✓ (prune note) | 5 ✓ (prune note) |
| Extra sections | — | — | `Future considerations` | — |

Observations: (a) every module reports zero TODOs while carrying ⚠️-marked open items in prose (`fields.md` "default_value is stored and displayed but never applied", `cards.md` "batch endpoint remains the real fix", ADR `08-02` follow-up on `/archived` origin) — the TODO section is not where TODOs live; (b) `Recent changes` entries routinely exceed 500 bytes and duplicate the ADR they cite, which is what pushes the sizes in 5.1; (c) `Last updated` reads as the sync date of the last feature, not of the last verification — none of the four was touched by a review that would have caught F-4 or F-7 (the `PhotoRenderer` move is 24 days old).

---

## 6. Escalations

**Q1 — Which object store is production on today: AWS S3 or Cloudflare R2?** (F-3)
Evidence for S3: commit `9493a71` "…and migrate production to it"; the uncommitted `docs/ENVIRONMENTS.md` edit dated 2026-09-16. Evidence for R2: ADR `2026-09-05` § Decision, constraint #25, `infrastructure.md` Recent changes, committed `ENVIRONMENTS.md:236-238`.
- (a) Production is on S3 → write one short ADR that supersedes the "R2 in production" clause of `2026-04-27` and corrects `2026-09-05`; fix constraint #25 and `infrastructure.md`; commit the `ENVIRONMENTS.md` edit.
- (b) Production is on R2 → the commit title and the working-tree edit are wrong; revert the edit.
- Recommendation: (a). The working-tree note is specific, dated, and describes a real incident (`.env.prod` pointing at the wrong bucket for eleven days).

**Q2 — Is it intended that `/cards/[code]/page.tsx` hands the `signCardPhotos()` result (15-minute bearer URLs) to `CardDetailClient`?** (F-2)
- (a) Not intended → defect: pass `stripCardPhotoKeys(raw)` to the client and keep the signed copy server-side for the design preview. No doc change.
- (b) Intended (the URL is the caller's own tenant's and expires) → amend ADR `2026-09-08-card-payload-photo-key-redaction` via a follow-up ADR to name the page as the documented exception; update `cards.md` §"Photo rendering in lists".
- Recommendation: (a). Two ADRs (`08-02` follow-ups, `09-08` consequences) describe the goal as "no bearer-token URL reaches a client that does not read it", and this client does not read it.

No other finding is AMBIGUOUS.

---

## 7. Verification ledger

**Method.** All four module docs, `INDEX.md`, `UPDATE-PROTOCOL.md`, `decisions/README.md` + `TEMPLATE.md`, `01-architecture.md`, `04-constraints.md`, and 32 ADRs were read in full. 112 source files were opened and read in full (every `Key files` path in the batch, the schema, all DAL/action/server files they depend on, and the routes). Line counts, test-case counts and CSS variables were checked with grep only after the file itself had been read.

**Verified (claims read against the lines cited):**
- `cards` — 128 of 135: all Key-files descriptions; data model; create / code assignment / edit / snapshot write & read / detail / search / URL state / return trip / photo rendering / hydration / lifecycle / gate / trash flows; all five extension points; interactions; all Recent-changes claims except those listed below.
- `card-types` — 52 of 54.
- `fields` — 91 of 103.
- `validations` — 58 of 63.

**Could not verify (and why):**
- `cards.md` Recent changes: "suite 641/641", "26 tests added" — requires running the test suite (forbidden this session).
- `cards.md` "`state-machine.ts` (its matrix test will fail)" — test exists (`state-machine.unit.test.ts`, 12 cases, per-transition `describe` blocks read via grep); "matrix" shape not asserted.
- `fields.md` claims about `ActiveCardZone`, `ActivityFeedEntryRow`, `HistoryTableRow` (photo cells, `formatValue` array handling) — `dashboard` / `history` modules, out of batch.
- `fields.md` "Measured in the browser: 1024×736" — unverifiable from source.
- `fields.md` `useWebcamCapture` behaviours — hook verified by grep (`facingMode: environment` :195, `enumerateDevices` :124, track release :108,140,179), not read in full.
- `fields.md` `optimizeImage` internals (centre-crop override) — `src/lib/images/optimize` not read; profile constants verified (`profiles.ts:12-20`).
- `validations.md` "mutation-verified against `<` / `>`" — unverifiable; the boundary cases themselves are present (`scan-validator.test.ts:285-334`).
- `validations.md` `multi-select.test.ts` contents — exists (24 cases), not read.
- `card-types.md` `CardTypeLinkedDesigns` link/unlink Server Actions — `card-designs` module, not read.
- ADR `2026-07-17-scan-behaviour` "override reason lands in `metadata.override_validation_errors`" — `actions` module, not read (`dal/actions.ts` was opened only for the snapshot / `metadataExtra` region, lines 517-570, 600-622).
- ADR `2026-07-17-stable-photo-routes`, `2026-08-04`, `2026-08-06-export-size` (design side) — out of batch; listed in §4 without a code verdict.

**Incidental code observations (not doc drift; recorded, not actioned):**
- `src/components/cards/CardForm.tsx:23` user-facing text contains the typo "automaticamenteupda"; `MIN_LENGTH` is imported at `:12` and unused, although the comment above says the copy is derived from it.
- `src/app/(dashboard)/card-types/[id]/page.tsx:75-80,303` — `ACTION_TYPE_META_DETAIL` has no `toggle` entry, so a user-defined toggle action (offered by `ActionsStep.tsx:106-112`) renders with the "Incrementar" icon and label on the detail page.
- `src/lib/actions/card-types.ts:75` — `UpdateCardTypeSchema` still accepts `isActive`, which `updateCardType` (`dal/card-types.ts:150-153`) ignores; dead input since lifecycle moved out.
- `src/lib/dal/scan-validations.ts:269-282` — `getRawScanValidationsByCardType` has no callers; its docblock claims otherwise (F-21).
- `src/components/card-types/WizardStepIndicator.tsx:6` and `card-types/new/page.tsx:4` say "4-step" wizard; it has five.
- `src/lib/db/schema/access-control.ts:154-158` — `log_type` docblock still says `card_edit` is "surfaced NOWHERE yet"; superseded by the read-path change.
