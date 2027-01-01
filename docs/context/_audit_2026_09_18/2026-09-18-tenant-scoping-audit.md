# Tenant-scoping and ownership audit

**Date**: 2026-09-18 · **Scope**: read-only · **Git state**: `main` @ `cc8e85a` (working tree has unrelated uncommitted edits) · **Intent sources**: `docs/context/foundation/02-conventions.md:50`, `foundation/04-constraints.md` #1–#2, `CLAUDE.md`.

Every classification below was made after reading the function body. Every claim cites lines that were opened. Line numbers refer to the files as they stand at `cc8e85a`.

---

## 1. Verdict

**Tenant isolation is not structurally sound.** Sixty-one of ninety-eight DAL functions constrain on the tenant, but the twenty-seven that do not are exactly the ones that manage a card type's children (field definitions, action definitions, scan validations, summary fields, design links), and nothing between the client and those functions checks ownership — a `master` of tenant A who holds one card-type UUID of tenant B can add an auto-executing action to B's card type, deactivate B's presence field, or block B's operational scans with a synthetic error rule. The worst reachable case needs no foreign identifier at all: five Server Actions in `src/lib/actions/tenants.ts` are guarded by `requireAuth()` alone, so any signed-in user can list every tenant's UUID and delete any tenant with full cascade, and the external API under `/api/cards/*` then hands that user every card of that tenant by enumerating five-digit codes.

---

## 2. Summary table

### Defects by classification and severity

| Class                                   | critical | high | medium | low | total |
| --------------------------------------- | -------- | ---- | ------ | --- | ----- |
| Attacker-controlled tenant identifier   | 2        | 0    | 1      | 0   | 3     |
| Missing ownership on cross-tenant write | 3        | 4    | 0      | 0   | 7     |
| Missing ownership on cross-tenant read  | 0        | 2    | 0      | 0   | 2     |
| Defence-in-depth / convention           | 0        | 0    | 1      | 4   | 5     |
| **total**                               | **5**    | **6**| **2**  | **4** | **17** |

### DAL functions (`src/lib/dal/*.ts`, 98 database-touching exports)

| Classification     | Count | Notes |
| ------------------ | ----- | ----- |
| `SCOPED`           | 61    | tenant predicate present for every identifier acted on |
| `SCOPED-BY-CALLER` | 10    | no predicate; every current caller passes an id from a tenant-scoped loader, or there is no caller (4 dead exports in `field-values.ts`, 1 in `scan-validations.ts`) |
| `UNSCOPED`         | 27    | no predicate and at least one caller passes an attacker-controlled id (see §4) |
| `UNRESOLVED`       | 0     | — |

`SCOPED-BY-CALLER`: `addFieldDefinition`, `reorderFieldDefinitions` (`field-definitions.ts:75-105, 191-225`; both actions pre-check with `getCardTypeById`, `actions/card-types.ts:209, 263`), `getAutoExecuteActions` (`actions.ts:301-338`; callers `actions/cards.ts:285, 333` pass the scanned card's own type), `getRawScanValidationsByCardType` (`scan-validations.ts:269-282`; zero callers), `setUserAvatar` (`members.ts:430-438`; caller passes its own `userId`, `actions/members.ts:514-520`), `updateTenantSettings` (`tenants.ts:105-120`; sole caller passes the session tenant, `actions/tenants.ts:179-181`), `setFieldValue` / `getFieldValues` / `deleteFieldValues` / `fieldValueExists` (`field-values.ts:169-252`; zero callers in `src/` — the strategy context has its own copy, `action-strategies/context.ts:117-137`).

`UNSCOPED` (27): `hasExistingValues`, `getFieldDefinitionsByCardType`, `updateFieldDefinition`, `deactivateFieldDefinition` · `createActionDefinition`, `updateActionDefinition`, `deactivateActionDefinition`, `getActionsForCardType`, `getCompatibleFieldsForAction`, `executeAction` (partial: `tenantId` accepted, used for the log row, the strategy lookup and the snapshot, not for loading the action definition), `getActionLogs` · `createScanValidation`, `updateScanValidation`, `deactivateScanValidation`, `reorderScanValidations`, `getScanValidationsByCardType` · `getSummaryFieldsForCardType`, `setCardTypeSummaryFields` (partial: `tenantId` accepted and written into the new rows, never used in the DELETE or the ownership check) · `getFilterableFieldDefinitions` · `getCommonFieldDefinitions` · `linkDesignToCardType`, `validateDesignAgainstCardType` (partial: design scoped, `cardTypeId` not) · `createCard` (partial: card row carries the session tenant, `cardTypeId` never verified) · `listTenants`, `getTenantById`, `updateTenant`, `deleteTenant`.

---

## 3. Schema tenancy model

Source: `src/lib/db/schema/access-control.ts`, `src/lib/db/schema/auth.ts`.

| Table                          | Tenancy      | Column / FK chain                                                                                   |
| ------------------------------ | ------------ | --------------------------------------------------------------------------------------------------- |
| `tenants`                      | root         | `id` (`:176-211`)                                                                                   |
| `card_types`                   | direct       | `tenant_id` FK (`:229-231`)                                                                         |
| `cards`                        | direct       | `tenant_id` FK (`:370-372`), plus `card_type_id` (`:367-369`) — two chains, not constrained to agree |
| `card_snapshots`               | direct       | `tenant_id` denormalised (`:541-543`)                                                               |
| `action_logs`                  | direct       | `tenant_id` denormalised (`:750-752`)                                                               |
| `tenant_members`               | direct       | `tenant_id` FK (`:829-831`)                                                                         |
| `member_invitations`           | direct       | `tenant_id` FK (`:869-871`)                                                                         |
| `dashboard_settings`           | direct       | `tenant_id` FK, unique (`:906-909`)                                                                 |
| `card_type_summary_fields`     | direct       | `tenant_id` denormalised (`:942-944`) **and** `card_type_id` — can disagree (V-10 writes rows where they do) |
| `card_type_active_zone_fields` | direct       | `tenant_id` denormalised (`:1003-1005`)                                                             |
| `card_designs`                 | direct       | `tenant_id` FK (`:1059-1061`)                                                                       |
| `card_type_designs`            | direct       | `tenant_id` denormalised, **no FK** (`:1110`) and `card_type_id` — can disagree (V-9 writes such rows) |
| **`field_definitions`**        | **transitive** | `card_type_id` → `card_types.tenant_id` (`:298-300`)                                              |
| **`action_definitions`**       | **transitive** | `card_type_id` → `card_types` (`:601-603`); `target_field_definition_id` → `field_definitions` (`:609-611`) — nothing forces the two to share a card type |
| **`scan_validations`**         | **transitive** | `card_type_id` → `card_types` (`:693-695`); `field_definition_id` → `field_definitions` (`:697-699`) |
| **`field_values`**             | **transitive, two chains** | `card_id` → `cards.tenant_id` (`:458-460`) and `field_definition_id` → `field_definitions` → `card_types` (`:461-463`). No constraint requires the card and the field definition to belong to the same card type, let alone the same tenant. V-7 and V-8 write rows where they do not. |
| `user`                         | claim only   | `tenant_id` nullable, no FK (`auth.ts:19-21`); this is what the session reads (`api/auth.ts:101`). Client-writable — see V-12 |
| `session`, `account`           | via `user`   | —                                                                                                   |
| `departure_feedback`           | none         | `tenant_name` text only (`:1140-1148`)                                                              |

The four transitive tables are where every `UNSCOPED` function lives except the tenant admin functions. The schema offers no help there: the predicate has to be a join through `card_types`, and 22 of the 27 unscoped functions simply do not write it.

---

## 4. Defects

Ordered by severity. "Reachable how" states leak paths for the identifier the attack needs; UUID unguessability is not treated as a control.

### Identifier leak paths shared by several defects

- **Own tenant UUID and own card UUIDs are exposed to every operator.** Object keys are `<tenantId>/<kind>/<ownerId>/<random>.<ext>` (`src/lib/storage/keys.ts:30-39`). Signed URLs embed the key in their path and reach the browser from: the card detail page (`src/app/(dashboard)/cards/[code]/page.tsx:92-95` signs, `:236-237` passes to a client component), the card edit page (`cards/[code]/edit/page.tsx:105-108`), the members page (`settings/members/page.tsx:39`), the external API (`api/cards/[code]/route.ts:46-48`) and the `302 Location` of `/api/photos/cards/[code]` (`route.ts:161-171`). DAL error messages also carry the tenant UUID and are returned verbatim by `actionHandler` (`dal/errors.ts:45-52`, `dal/cards.ts:513`, `dal/members.ts:74`; `api/response.ts:77-81`). None of this crosses tenants on its own; it means the tenant UUID is not a secret inside a tenant.
- **A foreign card-type UUID unlocks every child UUID.** `getActionsForCardTypeAction`, `getScanValidationsByCardTypeAction`, `getFieldDefinitionsForFilterAction`, `getCommonFieldDefinitionsAction` (V-6) return the ids of a card type's actions, rules and fields to any operator who supplies the card-type UUID.
- **Card-type UUIDs live in URLs**: `/card-types/<uuid>`, `/card-types/<uuid>/edit`, `/cards/new?cardTypeId=<uuid>` (`cards/page.tsx:187-191`, `cards/new/page.tsx:97`), `/cards?ct=<uuid>` (list state). Browser history, bookmarks, screenshots, shared links and any former member's memory are leak paths. The card-type detail page also prints the UUID in its footer (`card-types/[id]/page.tsx:395`).
- **A foreign tenant UUID yields everything**: with it, the external API (V-1) returns each card's `id`, `cardTypeId`, `tenantId` and `fields[].fieldDefinitionId` (`CardWithFields`, `dal/types.ts:197-199`, `:180-194`). V-2's `listTenantsAction` returns every tenant UUID.

### V-1 · critical
- Entry point: `src/app/api/cards/[code]/route.ts:36-37` and `src/app/api/cards/[code]/actions/[actionDefinitionId]/execute/route.ts:50-51` (tenant from the `x-tenant-id` request header, `src/lib/api/auth.ts:175-181`; no session, no key, no signature).
- Chain: route → `getCardByCode(code, tenantId)` (`dal/cards.ts:312-329`) → `signCardPhotos` (`dal/photo-urls.ts:19-35`) / `executeAction` (`dal/actions.ts:396-581`).
- Missing: any authentication of the tenant claim. The DAL is correctly scoped to the tenant the caller *names*.
- Reachable how: one tenant UUID (paths above; V-2 hands out all of them). Card codes are numeric and start at 5 digits (`src/lib/card-codes/constants.ts:21`), and the route distinguishes 404 (`NotFoundError` → `api/response.ts:144-146`) from 200, so the code space is enumerable in ≤ 100 000 requests per tenant.
- Read / write: read of every field value of every card (names, dates, photos as 15-minute signed URLs) and write via `execute` (any active action definition of any tenant — see V-8 — applied to the named card).
- Fix: replace `getTenantFromHeader` with a per-tenant API-key lookup that yields `{ tenantId, role }` (the `TODO: API_AUTH` already in the file), and until that exists return 404 from both routes in production.
- Confidence: high. This is the documented exception in constraint #2; it is reported because the rubric forbids discounting it and because V-2 turns it from "needs a leaked UUID" into "needs a login".

### V-2 · critical
- Entry point: `src/lib/actions/tenants.ts:69-77` (`createTenantAction`), `:138-145` (`getTenantAction(id)`), `:150-155` (`listTenantsAction`), `:160-169` (`updateTenantAction(id, …)`), `:222-229` (`deleteTenantAction(id)`) — every one guarded by `requireAuth()` only (`api/auth.ts:68-76`: session exists, nothing else).
- Chain: action → `listTenants()` / `getTenantById(id)` / `updateTenant(id)` / `deleteTenant(id)` (`dal/tenants.ts:78-80, 33-45, 55-70, 91-95`) — no predicate by nature; the tenant is the row.
- Missing: any authorization. The file header says so (`tenants.ts:4-8`: "no role check beyond `requireAuth()`. Add an `isSuperAdmin` guard once roles are introduced"). No super-admin role exists (`api/auth.ts:9-19`).
- Reachable how: no identifier needed for `listTenantsAction`; it returns every tenant's UUID, name, `logoObjectKey` and `scanStrategy`. Then `deleteTenantAction(uuid)` cascades `card_types`, `cards`, `field_values`, `action_logs`, `card_snapshots`, `tenant_members`, `member_invitations`, `dashboard_settings`, `card_designs` (every FK in `access-control.ts` is `onDelete: "cascade"` on `tenant_id`). Invocation: the module is a `"use server"` file imported by client components (`src/app/(auth)/onboarding/create-tenant/CreateTenantClient.tsx`, `src/app/(dashboard)/settings/SettingsClient.tsx`, `src/components/settings/reader/ReaderSettings.tsx`, `src/components/settings/retention/RetentionSettings.tsx`), so its exports are registered as Server Actions; no file in `src/` references the five actions above. Whether their action ids can be obtained without a client reference is **unresolved** (§6).
- Read / write: read (all tenants), write (rename any tenant), destructive write (delete any tenant and all its data).
- Fix: delete the five actions — nothing in `src/` calls them — or gate them behind a real super-admin check; `createTenantWithMasterAction` and `updateTenantSettingsAction` in the same file are correctly scoped and stay.
- Confidence: high on the defect; medium on reachability of the action ids.

### V-3 · critical
- Entry point: `src/lib/actions/actions.ts:224-242` (`createActionDefinitionAction(cardTypeId, …)`), `:248-257` (`updateActionDefinitionAction(id, …)`), `:263-270` (`deactivateActionDefinitionAction(id)`) — `requireMaster()` then the client id straight through.
- Chain: → `createActionDefinition(cardTypeId, …)` (`dal/actions.ts:102-166`: checks the target field belongs to *that* `cardTypeId`, `:107-123`, never that the card type is the caller's), `updateActionDefinition(id, …)` (`:177-228`: `where id`), `deactivateActionDefinition(id)` (`:235-248`: `where id`). None refuses `is_system` rows.
- Missing: `card_types.tenant_id = <session>` joined through `action_definitions.card_type_id`.
- Reachable how: one foreign card-type UUID (paths above); action ids then come from V-6. Former members hold both.
- Read / write: write. Consequences on the victim's door path: an action created with `isAutoExecute: true` runs on every operational scan of that type (`actions/cards.ts:333-348` loads `getAutoExecuteActions(card.cardTypeId)`); `updateActionDefinition` can flip `isAutoExecute` or set `config.amount` on an existing decrement; `deactivateActionDefinition` can retire the victim's system presence toggle (nothing checks `isSystem` at `:235-248`), after which presence stops flipping.
- Fix: thread `tenantId` into the three DAL functions and write the predicate as `EXISTS (card_types WHERE id = action_definitions.card_type_id AND tenant_id = $1)`; refuse `is_system` rows in `update`/`deactivate` while there.
- Confidence: high.

### V-4 · critical
- Entry point: `src/lib/actions/scan-validations.ts:84-100` (`createScanValidationAction(cardTypeId, …)`), `:106-115` (`update(id)`), `:121-128` (`deactivate(id)`), `:134-143` (`reorder(cardTypeId, ids)`).
- Chain: → `dal/scan-validations.ts:60-113` (field checked against the supplied `cardTypeId` only, `:65-81`), `:122-172`, `:179-192`, `:200-218`. No tenant column in any `where`.
- Missing: the same join through `card_types`.
- Reachable how: one foreign card-type UUID; rule ids from V-6.
- Read / write: write. A rule created with `severity: "error"` on the victim's type makes `hasErrorLevelFailures(initialScanResult)` true on every scan (`actions/cards.ts:284-328`), which blocks or pauses the victim's auto-actions — constraint #9 says validations never block, but the pause/block machinery keys on exactly this. `errorMessage` is attacker text shown to the victim's operators (`card-types/[id]/page.tsx:374-376`).
- Fix: same as V-3, in `dal/scan-validations.ts`.
- Confidence: high.

### V-5 · critical
- Entry point: `src/lib/actions/card-types.ts:228-237` (`updateFieldDefinitionAction(fieldDefinitionId, …)`), `:243-250` (`deactivateFieldDefinitionAction`). Contrast the ownership check the sibling actions perform at `:209` and `:263`.
- Chain: → `dal/field-definitions.ts:120-166` (`where id`), `:175-179` (delegates to update with `isActive: false`); `hasExistingValues` (`:32-42`) is the only guard and it concerns type changes, not ownership.
- Missing: join through `card_types`.
- Reachable how: field ids from V-6 given one foreign card-type UUID; also printed into the edit wizard's initial data for any tenant the attacker once belonged to (`card-types/[id]/edit/page.tsx:77-78`).
- Read / write: write. Can deactivate any field of the victim (including the system `__presence` field — no `isSystem` check), set `isRequired` so the victim's card edits start failing validation (`dal/cards.ts:110-141`), rewrite `validationRules` (select options), relabel, or change `fieldType` on a field with no values yet.
- Fix: thread `tenantId` into `updateFieldDefinition` / `deactivateFieldDefinition` (and `hasExistingValues`, which is reachable only through them).
- Confidence: high. This is Phase 1's F-1, extended by the `is_system` observation.

### V-6 · high
- Entry point: `src/lib/actions/actions.ts:97-104` (`getActionsForCardTypeAction`, operator), `:111-120` (`getCompatibleFieldsForActionAction`, master); `src/lib/actions/scan-validations.ts:69-76` (`getScanValidationsByCardTypeAction`, operator); `src/lib/actions/dashboard-settings.ts:100-107` (`getSummaryFieldsForCardTypeAction`, operator); `src/lib/actions/action-history.ts:134-142` (`getFieldDefinitionsForFilterAction`, operator), `:150-162` (`getCommonFieldDefinitionsAction`, operator); `src/lib/actions/card-designs.ts:245-253` (`validateDesignAgainstCardTypeAction`, master).
- Chain: → `dal/actions.ts:256-292, 350-367`; `dal/scan-validations.ts:227-260`; `dal/dashboard-settings.ts:94-102`; `dal/action-history.ts:619-653`; `dal/common-fields.ts:33-116`; `dal/card-designs.ts:376-421` (design scoped at `:382`, field definitions by `cardTypeId` alone `:383-392`). All `where card_type_id = $client`.
- Missing: join through `card_types`.
- Reachable how: one foreign card-type UUID (paths above). These reads are what turn that one UUID into every child UUID V-3/V-4/V-5 need.
- Read / write: read of configuration — field names, labels, validation rules (select options), action names, amounts, icons, scan-rule thresholds and error messages, summary-field selection. Not personal data.
- Fix: thread `tenantId` and join; `getCommonFieldDefinitions` becomes `(tenantId, cardTypeIds)` as `03-glossary.md:53` already claims.
- Confidence: high.

### V-7 · high
- Entry point: `src/lib/actions/cards.ts:708-716` (`createCardAction({ cardTypeId, code, values })`, admin).
- Chain: → `dal/cards.ts:250-299`: `getFieldDefinitionsByCardType(cardTypeId)` (`:274`, unscoped `field-definitions.ts:50-63`), `insertCardRow(cardTypeId, tenantId, …)` (`:180-191`, tenant = session, type = client), `insertFieldValues` (`:157-177`), `captureCardSnapshot(tenantId, card.id)` (`:294`, passes because the card row carries the session tenant), `enrichFieldValues(card.id, defs)` (`:297`, with the foreign definitions).
- Missing: `getCardTypeById(cardTypeId, tenantId)` before the insert.
- Reachable how: one foreign card-type UUID; field ids for `values` from V-6, or none (an empty `values` map still creates the card if the victim's fields are optional; if they are required the `ValidationError` echoes the victim's field labels, `dal/cards.ts:138-141`).
- Read / write: write — a card in tenant A whose `card_type_id` is B's, with `field_values` rows pointing at B's field definitions. `hasExistingValues` on B's fields is now true (`field-definitions.ts:32-42`), so B can no longer change those field types (`:136-146`); a hard delete of B's type cascades A's card away (`schema:367-369`). Read — B's field schema (name, label, type, required, rules) in the returned `fields`.
- Fix: verify the card type in `createCard` (accept the join cost) or pre-check in the action as `addFieldDefinitionAction` does.
- Confidence: high.

### V-8 · high
- Entry point: `src/lib/actions/actions.ts:134-188` (`executeActionAction({ cardId, actionDefinitionId })`, operator); `src/lib/actions/cards.ts:443-607` (`resumeAutoActionsAction`, `input.pendingActionIds` at `:474-502`, executed with `operatorOverride: true`); `src/app/api/cards/[code]/actions/[actionDefinitionId]/execute/route.ts:84-89` (URL segment).
- Chain: the card is scoped (`getCardLifecycleStatus(cardId, tenantId)` `:145`; `getCardByCode` `:450`; route `:71`) → `executeAction` (`dal/actions.ts:396-581`) loads the action definition by `id` + `isActive` only (`:405-430`), upserts `field_values (cardId, actionDef.targetFieldDefinitionId)` (`:503-515`), snapshots (`:529`), writes the log row with the foreign `actionDefinitionId` (`:557-572`), returns the foreign field's `name`/`label` (`:574-580`).
- Missing: `action_definitions.card_type_id = <the card's card_type_id>` (one predicate; the tenant follows from the card).
- Reachable how: foreign action-definition UUID via V-6.
- Read / write: write — a `field_values` row on the caller's own card keyed by the victim's field definition (blocks the victim's type changes as in V-7; invisible in the caller's own snapshots because `source.ts:86` joins definitions by the card's type). Read — the victim's action name, config, target-field name and label, returned to the caller and rendered in the caller's own feed/history through the `action_definitions` join (`dal/action-history.ts:474`, `dal/activity-feed.ts:119-122`). The victim's strategy is not run (`:460-464` resolves by the caller's tenant).
- Fix: add the card-type predicate to the definition load in `executeAction` (`:420-425`).
- Confidence: high.

### V-9 · high
- Entry point: `src/lib/actions/card-designs.ts:214-221` (`linkDesignToCardTypeAction(cardDesignId, cardTypeId)`, master).
- Chain: → `dal/card-designs.ts:310-340`: design scoped (`:315`), existing-link check by `cardTypeId` + `kind` with no tenant (`:317-326`), insert with the caller's `tenantId` and the foreign `cardTypeId` (`:334-337`; `card_type_designs.tenant_id` has no FK, `schema:1110`).
- Missing: `getCardTypeById(cardTypeId, tenantId)`.
- Reachable how: one foreign card-type UUID.
- Read / write: write. The victim can neither see the row (`listDesignsForCardType` filters its own tenant, `:112-120`) nor remove it (`unlinkDesignFromCardType` filters its own tenant, `:351-359`), and can no longer link a design of that kind: its own `linkDesignToCardType` hits the tenant-less uniqueness check and throws (`:328-332`; DB constraint `schema:1123-1126`).
- Fix: verify the card type before the insert; add `tenant_id` to the existing-link check.
- Confidence: high.

### V-10 · high
- Entry point: `src/lib/actions/dashboard-settings.ts:167-178` (`setCardTypeSummaryFieldsAction(cardTypeId, { fieldDefinitionIds })`, master). Contrast `setCardTypeActiveZoneFieldsAction` in the same file, which pre-checks with `getCardTypeById` (`:206`).
- Chain: → `dal/dashboard-settings.ts:204-257`: field check by `cardTypeId` alone (`:211-219`), `DELETE … WHERE card_type_id = $client` with no tenant (`:237-239`), `INSERT` rows carrying the caller's `tenantId` and the foreign `cardTypeId` (`:244-254`). `tenantId` is accepted and never used as a predicate — the accepted-but-unused shape.
- Missing: tenant in the DELETE and in the ownership check.
- Reachable how: one foreign card-type UUID; field ids from V-6.
- Read / write: write. The victim's feed summary configuration for that type is deleted (`getFeedSummaryFieldConfig` filters by its tenant, `:174-179`, so the attacker-tagged rows are invisible to it); the caller's own feed config now carries rows for a card type it does not own.
- Fix: use `tenantId` in the DELETE and join the field check through `card_types`.
- Confidence: high.

### V-11 · high
- Entry point: `src/lib/actions/actions.ts:194-203` (`getActionLogsAction(cardId, …)`, operator).
- Chain: → `getActionLogs(cardId, …)` (`dal/actions.ts:632-653`, `where card_id`).
- Missing: `action_logs.tenant_id = <session>` — the column exists and is indexed (`schema:750-752, 800`).
- Reachable how: a foreign card UUID. Identified paths: signed-URL object keys (visible only to the victim's own members), the external API's `id` field (needs the tenant UUID), a former member. No path for a stranger identified.
- Read / write: read — the victim card's complete log: `executed_at`, `executed_by` user ids, `metadata` with `before_value`/`after_value`, `cardCode`, `operator_override`, `override_validation_errors`, `invitationSettlement`, `card_snapshot_id`. Operational data about a resident's card.
- Fix: add `eq(actionLogs.tenantId, tenantId)`; the action already has `tenantId` in scope. No caller in `src/` uses this action; deleting it is also acceptable.
- Confidence: high.

### V-12 · medium
- Entry point: `POST /api/auth/update-user` (`src/app/api/auth/[...all]/route.ts:4` mounts every Better Auth route).
- Chain: Better Auth 1.5.0 `update-user.mjs:14-19` accepts any JSON keys from a session holder, `:55-68` passes the unknown keys through `parseUserInput(…, "update")` and writes them, then refreshes the session cookie; `dist/db/schema.mjs:35-53` rejects a field only when `input === false`. The project declares `tenantId` without `input: false` (`src/lib/auth.ts:45-52`). So `{ "tenantId": "<any uuid>" }` writes `user.tenant_id` (`auth.ts:21`) and `requireRole` reads it back as the tenant of record (`api/auth.ts:101`).
- Missing: `input: false` on the field.
- Reachable how: no identifier needed to write it; a foreign tenant UUID to point it somewhere.
- Read / write: no cross-tenant access today — every consumer re-verifies membership (`api/auth.ts:110-117`, `(dashboard)/layout.tsx:46-56`, `actions/members.ts:381-395`), and a spoofed claim only locks the user out. It is a defence-in-depth gap: the tenant of record is one unauthenticated-to-the-app POST away from attacker control, and `getMemberByUserId` is the only thing between that and cross-tenant reads. It also lets a user who holds two memberships (possible via `addExistingUserAction`, `actions/members.ts:82-130`, and invitation path B, `invitations.ts:214-232`) switch tenants outside any app control.
- Fix: `tenantId: { …, input: false }`; keep writing it server-side via `auth.api.updateUser` as today.
- Confidence: high on mechanism (library source read); the end-to-end request was not exercised.

### V-13 · medium
- Entry point: none today — structural.
- Chain: `executeAction` (`dal/actions.ts:396-581`) loads the card by `id` alone (`:466-477`) and writes the field value (`:503-515`) *before* the tenant-checked `captureCardSnapshot` (`:529`, `snapshots/capture.ts:28-36` → `source.ts:90-91` `tenant_id = $1`). A foreign `cardId` would be written first and only then throw. Every current caller passes a tenant-verified id (`actions/actions.ts:145`, `actions/cards.ts:200, 450`, execute route `:71`).
- Missing: `cards.tenant_id = input.tenantId` on the card load, or moving the snapshot's tenant check ahead of the write.
- Reachable how: no leak path identified; not reachable from a client today.
- Read / write: potential write.
- Fix: add the predicate at `:466-470` and throw before step 4.
- Confidence: high.

### V-14 · low
- Entry point: `src/lib/actions/account.ts:77-87` (`submitDepartureFeedbackAction`, no auth by design).
- Chain: → `UPDATE departure_feedback SET reason, comment WHERE id = $client`.
- Missing: nothing tenant-related; the table has no tenant. Anyone holding a `feedbackId` can overwrite another leaver's reason/comment.
- Reachable how: the id is in the goodbye URL (`?fid=`), see `deleteAccountAction` (`:60`).
- Read / write: write of two free-text columns; no read.
- Fix: none required for tenancy; a single-use flag would close it.
- Confidence: high.

### V-15 · low
- Entry point: `src/lib/actions/uploads.ts:162-196` (`requestPhotoUploadUrlAction`).
- Chain: for `card-photo` / `card-design-image` the `ownerId` is never checked (`:102-109`); it becomes a path segment under the caller's own tenant prefix (`:176-181`, `keys.ts:30-39`). `confirmPhotoUploadAction` refuses keys outside the caller's tenant (`:211-215`, `validation.ts:29-39`).
- Missing: ownership of `ownerId`. No cross-tenant effect — the prefix is the caller's.
- Reachable how: n/a.
- Read / write: write into the caller's own prefix under an arbitrary owner segment.
- Fix: verify `ownerId` is a card / design of the caller's tenant.
- Confidence: high.

### V-16 · low
- Entry point: none.
- Chain: dead unscoped exports — `setFieldValue`, `getFieldValues`, `deleteFieldValues`, `fieldValueExists` (`dal/field-values.ts:169-252`) and `getRawScanValidationsByCardType` (`dal/scan-validations.ts:269-282`) have no caller in `src/`. They are re-exported by the barrel (`dal/index.ts:16, 21`), so the next caller inherits the gap.
- Missing: `tenantId`.
- Reachable how: n/a.
- Read / write: n/a.
- Fix: delete them, or scope them before anything imports them.
- Confidence: high.

### V-17 · low
- Entry point: any action that surfaces a DAL error.
- Chain: `DuplicateCodeError` (`dal/errors.ts:45-52`), `updateCard`'s `NotFoundError` (`dal/cards.ts:513`), `getMemberByUserId`'s (`dal/members.ts:74`) embed the tenant UUID in `message`; `actionHandler` returns `err.message` to the client (`api/response.ts:77-88`).
- Missing: nothing cross-tenant. The message reveals the caller's own tenant UUID, which is the only credential V-1 asks for.
- Reachable how: trigger a duplicate code.
- Read / write: read of own tenant id.
- Fix: keep UUIDs out of user-facing messages (the photo route already does this deliberately, `api/photos/cards/[code]/route.ts:135-139`).
- Confidence: high.

---

## 5. Safe by construction

One line each; the next reader can skip these.

- **Session-to-tenant resolution** — `requireRole` reads the claim and re-validates membership per request (`api/auth.ts:90-132`); `(dashboard)/layout.tsx:33-56` repeats it; `getMemberByUserId` filters `tenant_id + user_id + is_active + removed_at IS NULL` (`dal/members.ts:57-79`). Sound, modulo V-12.
- **Cards** — `getCardByCode`, `getCardById`, `getCardLifecycleStatus`, `updateCard`, `updateCardCode`, `listCards`, `searchCards`, `countLiveCardsForCardType`, `listArchivedCards` all constrain on `cards.tenant_id` (`dal/cards.ts:319, 350, 380-384, 421, 452, 509, 602-612, 662-666, 728-732`). Search/list field filters and card-type filters are extra predicates on tenant-filtered rows and cannot widen the set.
- **Card types** — every function in `dal/card-types.ts` constrains on `tenant_id` (`:89, 157, 185, 214, 224`); `getCardTypeWithFullSchema` verifies ownership before its unscoped child reads (`:122-127`). All pages under `card-types/[id]`, `cards/[code]`, `card-designs/[id]` load through these scoped functions with the session tenant (`card-types/[id]/page.tsx:105`, `edit/page.tsx:59`, `cards/[code]/page.tsx:92`, `edit/page.tsx:66,73`, `card-designs/[id]/edit/page.tsx:41,47`).
- **Lifecycle** — every transition and hard delete is a single statement with `tenant_id = <session>` (`server/lifecycle/cards.ts:54-63, 93-112`; `card-types.ts:47-59, 73-89, 149-189, 224-265`; `purge.ts:74-118, 141-170`); the actions pass the session tenant (`actions/lifecycle.ts`).
- **Presence** — provisioning CTEs anchor on `card_types WHERE id AND tenant_id` (`server/presence/provisioning.ts:78-81, 240-243`); bulk close on `ct.tenant_id` (`close.ts:128`); reads on `cards.tenant_id` / `card_types.tenant_id` (`dal/presence.ts:102-105, 150-156, 297-303`).
- **Snapshots** — write and read paths both carry `tenant_id` predicates (`snapshots/ensure-snapshot.ts:85-101`, `source.ts:90-91`, `resolve.ts:112-120`).
- **Feed and history** — `getActivityFeed`, `getActionHistory`, `getActionHistoryForExport`, `getHistoryFilterOptions` all start from `action_logs.tenant_id` (`dal/activity-feed.ts:123-127`; `dal/action-history.ts:159, 564, 586, 600`); client-supplied filter ids (card types, action definitions, users, field ids) only narrow that set.
- **Dashboard settings and active-zone grid** — `getDashboardSettings`, `upsertDashboardSettings`, `getSummaryFieldsForCardTypes`, `getFeedSummaryFieldConfig` scoped (`dal/dashboard-settings.ts:40, 62-71, 121-126, 174-179`); `setCardTypeActiveZoneFieldsAction` pre-checks ownership (`actions/dashboard-settings.ts:206`) and the DAL deletes/inserts with `tenant_id` (`dal/active-card-zone-fields.ts:205-212, 216-227`).
- **Members and invitations** — every member mutation resolves the target with `getMemberById(tenantId, memberId)` (`actions/members.ts:151, 187, 236, 282, 319, 493`; `dal/members.ts:87-107`); `revokeInvitation` checks tenant (`dal/invitations.ts:115-128`); accept-by-token is capability-scoped by design (`invitations.ts:26-40`, `actions/invitations.ts:190-284`). Avatar uploads verify the target member is in the caller's tenant (`actions/uploads.ts:119-139`).
- **Card designs** — all CRUD, duplicate, archive, unlink and list functions constrain on `card_designs.tenant_id` / `card_type_designs.tenant_id` (`dal/card-designs.ts:61-64, 91-97, 112-137, 149-157, 224-230, 247-258, 277, 351-359, 431-437, 448-451`).
- **Photo route** — session-authenticated, card scoped by tenant, key re-asserted against the tenant prefix, 404 for both "not yours" and "no photo" (`api/photos/cards/[code]/route.ts:106-154`).
- **Cron purge** — cross-tenant by design, authenticated by constant-time secret and fail-closed (`api/cron/purge-archived/route.ts:50-72`).
- **Own-tenant settings actions** — `updateTenantSettingsAction`, `updateCurrentTenantNameAction`, `setCurrentTenantLogoAction`, `deleteAccountAction` use the session tenant (`actions/tenants.ts:175-216`, `actions/account.ts:25-62`).
- **Invitation strategy writes** — `setFieldValue` is bound to the executing card (`action-strategies/context.ts:151-171`) and the auxiliary field id is a compile-time constant (`invitation-strategy.ts:127-134, 694-697`).

---

## 6. Unresolved

- **Server Action id discovery (V-2).** The five tenant admin actions have no client reference in `src/`. They are registered because their module is imported by client components, but whether Next.js 16 exposes an invokable id for an export that no client bundle references was not verified — that requires inspecting a build's server-reference manifest, and builds were out of scope. Treat the actions as reachable until a build says otherwise.
- **`src/hooks/useCardTypeWizard.ts`** — the only UI caller of the V-3/V-4/V-5 actions. Not read; it does not change the finding (the actions are the trust boundary), but the ids it submits were not traced.
- **`src/lib/action-strategies/invitation-strategy.ts`** — only `:127-134` and `:600-705` were read (the config constants and the write path). The rest was not traced.
- **Downstream effect of orphan `field_values` / `card_type_summary_fields` / `card_type_designs` rows (V-7, V-8, V-9, V-10)** on the victim's surfaces was checked against the DAL reads in scope; consumers under `src/components/` and `scripts/` were not read.
- **Production exposure of `/api/cards/*`** cannot be established from the tree; nothing in `src/` disables the routes by environment.
- **Better Auth end-to-end (V-12)**: the library's filtering code was read; the request was not sent.

---

## 7. Remediation pattern, structural prevention, ranked order, test coverage

### 7.1 Remediation pattern — recommend threading `tenantId` into the DAL

Two options were on the table: an ownership pre-check in each action (`getCardTypeById(cardTypeId, tenantId)` first, the pattern at `actions/card-types.ts:209, 263` and `actions/dashboard-settings.ts:206`), or `tenantId` in every DAL signature with the predicate written as a join through `card_types` (what `02-conventions.md:50` mandates). **Thread it into the DAL, consistently.** Justification from this codebase:

1. The pre-check pattern already exists and already failed: the two checked and the two unchecked field-definition actions sit in the same file, twenty lines apart (`actions/card-types.ts:203-250`). A convention that lives in each caller's memory produced this audit.
2. The DAL is the layer the code base already tests for isolation (`dal/__tests__/critical-rules.integration.test.ts:212-236` asserts on `getCardByCode` / `getCardById` / `getCardTypeById`, not on any action), and it is the layer with multiple callers: pages, actions, the external route, strategies and scripts all import `@/lib/dal`. A pre-check in `actions/` protects one of those.
3. Sixty-one functions already follow the DAL pattern. Twenty-seven do not. Making the twenty-seven look like the sixty-one is a smaller change than inventing a second convention.
4. For the four transitive tables the predicate is a join whichever layer writes it; putting it in the DAL means it is written once per function instead of once per caller.
5. A signature rule ("every exported DAL function takes `tenantId` and uses it") is checkable by a script; "did every action pre-check?" is not.

Keep the pre-check where it already exists — it costs nothing — but it is not the fix.

**Migration cost.** DAL: `field-definitions.ts` (4 functions), `scan-validations.ts` (5), `actions.ts` (7 incl. `executeAction`'s definition load and `getActionLogs`), `common-fields.ts` (1), `dashboard-settings.ts` (2), `card-designs.ts` (2), `action-history.ts` (1), `cards.ts` (`createCard`), `card-types.ts` (pass-through in `getCardTypeWithFullSchema`) — 9 files. Actions: `card-types.ts`, `scan-validations.ts`, `actions.ts`, `dashboard-settings.ts`, `card-designs.ts`, `action-history.ts`, `cards.ts` — 7 files, all already hold `tenantId` from the guard. Routes: `execute/route.ts` — 1. Plus `tenants.ts` (delete five actions), `auth.ts` (`input: false`), and the four tests in §7.4. About 20 files; no schema change required for the DAL fix.

### 7.2 Structural prevention

- **Practical and cheap: denormalise `tenant_id` onto the transitive tables.** The schema already does this for `card_snapshots`, `action_logs`, `card_type_summary_fields`, `card_type_active_zone_fields` and `card_type_designs` (`schema:541, 750, 942, 1003, 1110`). Adding `tenant_id NOT NULL` (backfilled from `card_types`) to `field_definitions`, `action_definitions` and `scan_validations` turns every missing join into a missing `eq()`, which is what the 61 scoped functions already write and what a reviewer sees at a glance. It does not make the omission unrepresentable, but it removes the one excuse the transitive tables had. One migration, three tables; the presence provisioning CTEs (`provisioning.ts:96-114, 141-162`) gain one column each.
- **Makes the class unrepresentable at compile time: a branded verified id.** Have `getCardTypeById` / `listCardTypes` return `id: VerifiedCardTypeId` (a branded string), and make the child-table DAL functions accept only that brand for `cardTypeId`. A raw string from a client cannot be passed without first going through a tenant-scoped loader; the compiler enforces it. Feasible here because every child function is keyed by `card_type_id` and every action already has `tenantId` in scope — the brand replaces the join for the five card-type-keyed DAL files. It does not cover functions keyed by the child's own id (`updateFieldDefinition(id)`, `updateActionDefinition(id)`, `updateScanValidation(id)`, `getActionLogs(cardId)`), which still need the predicate. Cost: one type, one cast site per loader, signature changes in the same files 7.1 touches anyway.
- **Checkable by script, today:** every `export async function` in `src/lib/dal/*.ts` whose body references `fieldDefinitions`, `actionDefinitions`, `scanValidations`, `fieldValues`, `cardTypeSummaryFields` or `cardTypeDesigns` must declare a `tenantId` parameter *and* mention it inside a `where(`/`sql\`` — a `pre-push` check with an allow-list for pure helpers. It would have flagged 22 of the 27 today.
- **Not practical here: Postgres row-level security.** The Neon HTTP driver (`04-constraints.md` #28; `db/index.ts`) runs one statement per request with no session, so `SET LOCAL app.tenant_id` cannot precede a query. RLS would require moving to the WebSocket driver first.
- **Not available: an ESLint rule** that understands "this identifier came from the client" — no.

### 7.3 Remediation order

1. **V-2** — delete `createTenantAction`, `getTenantAction`, `listTenantsAction`, `updateTenantAction`, `deleteTenantAction` from `src/lib/actions/tenants.ts` (no caller in `src/`).
2. **V-1** — return 404 from both `/api/cards/*` routes unless a per-tenant API key resolves the tenant; then implement the key lookup that `getTenantFromHeader`'s TODO describes.
3. **V-3, V-4, V-5** — thread `tenantId` into `dal/actions.ts` (definition CRUD), `dal/scan-validations.ts` and `dal/field-definitions.ts` with a join through `card_types`, and refuse `is_system` rows in the update/deactivate paths.
4. **V-8** — in `executeAction`, add `action_definitions.card_type_id = <the loaded card's card_type_id>` to the definition load and move the card load (with `tenant_id`) ahead of it.
5. **V-10** — use `tenantId` in `setCardTypeSummaryFields`' DELETE and join its field check through `card_types`.
6. **V-7** — `createCard` verifies `cardTypeId` against `tenantId` before inserting.
7. **V-9** — `linkDesignToCardType` verifies the card type and adds `tenant_id` to its existing-link check.
8. **V-6, V-11** — add the tenant predicate to the seven read functions and to `getActionLogs` (or delete `getActionLogsAction`, which nothing calls).
9. **V-12** — `input: false` on the `tenantId` additional field in `src/lib/auth.ts`.
10. **V-13, V-15, V-16, V-17** — reorder the tenant check in `executeAction`, verify `ownerId` for card/design uploads, delete the dead `field-values` and `getRawScanValidationsByCardType` exports, strip UUIDs from user-facing error messages.

### 7.4 Test coverage

What exists (files opened only to the cited lines; the assertions were read via grep and the surrounding `it(...)` blocks):

- `src/lib/dal/__tests__/critical-rules.integration.test.ts:212-236` — two tenants; asserts `getCardByCode`, `getCardById` and `getCardTypeById` reject tenant B's id for tenant A's rows.
- `src/lib/dal/__tests__/archived-listings.integration.test.ts:123, 169` — archived cards/types do not leak across tenants.
- `src/lib/dal/__tests__/presence.integration.test.ts:269` — `getPresenceOccupants` does not leak across tenants.
- `src/lib/server/lifecycle/__tests__/lifecycle.integration.test.ts:191`, `purge.integration.test.ts:167, 224`, `purge-retention.integration.test.ts:180-207` — lifecycle transitions and purge refuse another tenant's rows and isolate retention.
- `src/lib/server/presence/__tests__/provisioning.integration.test.ts:139`, `close.integration.test.ts:155-157` — provisioning refuses a foreign card type; bulk close leaves the other tenant untouched.
- `src/lib/snapshots/__tests__/ensure-snapshot.integration.test.ts:195`, `resolve.integration.test.ts:104` — snapshot write and read refuse a foreign card / snapshot.
- `src/lib/storage/__tests__/validation.test.ts:19`, `keys.test.ts:61` — key prefix checks refuse another tenant's key.

What does not exist: no test asserts cross-tenant denial for `field-definitions`, `scan-validations`, `actions` (definition CRUD, `executeAction`, `getActionLogs`), `common-fields`, `dashboard-settings` summary fields, `card-designs` links, `tenants`, or for any Server Action or route handler. A grep for two-tenant fixtures (`otherTenant|tenantB|another tenant|cross-tenant`) over `src/lib/actions/__tests__/` and `src/app/` returns nothing; those test files were not read beyond that grep. Every isolation test that exists covers a function that was already correct; none covers the twenty-seven that are not.
