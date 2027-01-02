# Module: holder-types

**Last verified**: 2026-09-18 @ cc8e85a · **Last feature**: the Fields step trimmed — typed defaults, Spanish rule labels, fewer rules

## Responsibility

Defining the shape of holder families: the 5-step wizard (basic info → fields → actions → scan validations → review), HolderType CRUD, and transforming DB schemas into wizard draft state for edit mode.

Field definition, action definition, and scan validation details are owned by their respective modules — this module orchestrates them inside the wizard.

## Key files

- `src/app/(dashboard)/holder-types/page.tsx` — List view (OPERATOR+). Reads `?flash&n` to show a `FlashMessage` after an archive redirect (cascade size in `n`).
- `src/app/(dashboard)/holder-types/new/page.tsx` — Create wizard shell (MASTER).
- `src/app/(dashboard)/holder-types/[id]/page.tsx` — Detail, full schema (OPERATOR+). Renders `HolderTypeLifecycleControls` (MASTER only) and fetches `countLiveHoldersForHolderType` for the archive cascade warning.
- `src/app/(dashboard)/holder-types/[id]/edit/page.tsx` — Edit wizard shell (MASTER). Maps DB rows to `WizardInitialData`.
- `src/components/holder-types/HolderTypeWizard.tsx` — Wizard container, uses `useHolderTypeWizard`.
- `src/components/holder-types/WizardStepIndicator.tsx` — Step dots.
- `src/components/holder-types/HolderTypeHolder.tsx` — Holder-type tile in list view.
- `src/components/holder-types/HolderTypeList.tsx` — Grid of `HolderTypeHolder`.
- `src/components/holder-types/steps/BasicInfoStep.tsx` — Name + description + the **"Control de presencia"** checkbox. That checkbox is the entire user-facing surface of presence control; the field and action it needs are provisioned server-side and never appear in the Fields or Actions steps. See `modules/presence.md`.
- `src/components/holder-types/steps/FieldDefinitionsStep.tsx` — `FieldList` + `FieldEditor`. Its "Con validación" stat counts through `countValidationRules`, so a select's options do not inflate it.
- `src/components/holder-types/steps/ActionsStep.tsx` — Action add/remove/configure.
- `src/components/holder-types/steps/ScanValidationsStep.tsx` — Scan validation rules.
- `src/components/holder-types/steps/ReviewStep.tsx` — Read-only summary.
- `src/hooks/useHolderTypeWizard.ts` — 5-step state + sequential Server Action submit.
- `src/lib/dal/holder-types.ts` — `listHolderTypes` (excludes archived), `listArchivedHolderTypes` (trash listing: only archived, joins the archiver's name + grouped cascade holder count), `getHolderTypeWithFullSchema`, create/update (descriptive fields only).
- `src/lib/actions/holder-types.ts` — Server Actions for create/update, plus `setPresenceControlAction(holderTypeId, enabled)` (MASTER). Lifecycle moved out (see `modules/lifecycle.md`).
- `src/lib/server/presence/provisioning.ts` — `enablePresenceControl` / `disablePresenceControl`. One data-modifying CTE each, idempotent in both directions.
- Holder-type lifecycle (state controls, archive cascade, trash, hard delete): `docs/context/modules/lifecycle.md`.
- `src/components/holder-types/HolderTypeLinkedDesigns.tsx` — Linked designs section on detail page; link/unlink per kind slot (MASTER interactive; OPERATOR read-only).

## Data model (relevant subset)

- `holder_types(id, tenant_id, name, description, status, archived_at, archived_by, status_before_archive, presence_field_definition_id, timestamps)`

`presence_field_definition_id` (nullable FK → `field_definitions`, `ON DELETE SET NULL`) designates the boolean field holding "inside the facility". NULL = this holder type does not participate in presence control. **The designation IS the state** — the wizard's checkbox reads `!== null` and there is nothing else to consult.

`status` is `lifecycle_status`; a CHECK forbids `expired` (holders only). Replaced the `is_active` boolean in migration 0017.

Depends on `field_definitions`, `action_definitions`, `scan_validations` (owned by `fields`, `actions`, `validations` modules).

## Main flows

### Create (master)

1. `/holder-types/new` → `HolderTypeWizard` in create mode.
2. Draft state managed by `useHolderTypeWizard()`.
3. Submit runs Server Actions sequentially: create `holder_type` → create fields → create actions → create scan validations → `setPresenceControlAction` (last, so the provisioned system field lands after the user's fields).
4. On success, navigate to `/holder-types/{holderTypeId}`.

### Edit (master)

1. `/holder-types/[id]/edit` → server component fetches via `getHolderTypeWithFullSchema`.
2. Maps DB rows to draft shape using the **tempId convention**:
   - Fields: `fieldDrafts[i].tempId = field.id; fieldDrafts[i].id = field.id`.
   - Actions: `actionDrafts[i].targetFieldTempId = action.targetFieldDefinitionId`.
   - Scan validations: `scanValidationDrafts[i].fieldTempId = sv.fieldDefinitionId`.
3. Wizard diffs drafts against DB ids to decide create / update / soft-delete per row.
4. Limits: an existing scan validation cannot be edited or reordered, only removed and re-added — `HolderTypeWizard` wires `addScanValidation` / `removeScanValidation`, and the hook's `updateScanValidation` / `reorderScanValidations` are never called. An action's type and its target field are locked once the action exists (`ActionsStep`).

⚠️ The loader drops `is_system` rows **before** the tempId mapping (`excludeSystemFields` / `excludeSystemActions`), so they never enter the draft state. If one did, the diffing would treat it as user-owned: reordering could move it and removing it would deactivate the presence field out from under the feature.

`presenceEnabled` lives on `basicInfo` and is submitted **unconditionally** via `setPresenceControlAction(id, desired)` — provisioning is idempotent both ways, so the wizard never has to know which transition it is.

### Detail view

`getHolderTypeWithFullSchema(holderTypeId, tenantId)` checks the tenant through `getHolderTypeById`, then returns the holder type's own columns spread at the top level plus `fieldDefinitions`, `actionDefinitions` and `scanValidations` (`HolderTypeWithFullSchema extends HolderType`; there is no `holderType` key). Used by detail page and edit page loaders.

## Extension points

- **New wizard step** → add `steps/<new>Step.tsx`, extend `useHolderTypeWizard` state machine, add indicator position, extend submit pipeline.
- **New HolderType-level setting** → add column to `holder_types`, extend `BasicInfoStep` (and `BasicInfo` in `useHolderTypeWizard`), extend DAL and Server Actions. Presence control is the worked example end to end.
- **New validation at submit** → there is no draft-level validator: step gating is the inline `canAdvance` expression in `src/hooks/useHolderTypeWizard.ts`, which checks only `basicInfo.name`. Add the check there (draft-level) and in the corresponding DAL function (persistence-level).

## Module interactions

- Reads from / writes to: `fields` (field definitions), `actions` (action definitions), `validations` (scan validations).
- Consumed by: `holders` (HolderType drives the Holder form dynamically), `card-designs` (link picker fetches holder type list; detail page shows linked designs).

## Recent changes

- 2027-01-02 — The detail page shows a toggle action as «Alternar» with its own icon; it used to read «Incrementar». Its action map is keyed by `ActionType` and has no fallback, so a new type without an entry fails the build.
- 2027-01-01 — Renamed from card types. No behaviour change. ADR `2027-01-01-card-to-holder-rename.md`.
- 2026-09-08 — The field editor was simplified for the master configuring a holder type. «Valor por defecto» now matches the field type (`DefaultValueInput`) and disappears for a photo; the rules configurator shows Spanish labels instead of raw identifiers (`minLength` → «Longitud mínima»); and `mustBeTrue`, `pastOnly`/`futureOnly`, `maxSizeKb`/`allowedFormats` no longer appear, which leaves `boolean` and `photo` with no «Reglas de validación» section at all. Owned by `fields` / `validations`. ADR `2026-09-08-validation-rules-configurator-surface.md`.
- 2026-09-08 — The Fields step stopped presenting a select's option list as a validation rule. `FieldEditor` renders the new `SelectOptionsEditor` for `select` and hides the «Reglas de validación» heading for it (the type has no validation rules left once its two configuration rules are filtered out). `ReviewStep`, `FieldDefinitionsStep` and the holder-type detail page now badge «N opciones» apart from «N reglas» via `countValidationRules`. Owned by `fields` / `validations`; this module only orchestrates. ADR `2026-09-08-select-options-are-configuration.md`.
- 2026-08-24 — Presence control is a single checkbox in `BasicInfoStep` ("Control de presencia"), surfaced again in `ReviewStep`. `holder_types` gained `presence_field_definition_id`; `setPresenceControlAction` (MASTER) delegates to the provisioning CTEs. The wizard's edit loader now excludes `is_system` rows before the tempId mapping, and the holder-type detail page and list tiles do the same, so the auto-created field and action appear in ZERO configuration screens. ADR `2026-08-24-presence-control.md`.
- 2026-07-17 — Lifecycle state controls, phase 3 of 5. `HolderTypeLifecycleControls` on the detail page (MASTER) lets a master activate / deactivate / archive a type; archive confirmation states the cascade size via `countLiveHoldersForHolderType` and redirects with `?flash=type-archived&n=`. Placed on the detail page, not inside the edit wizard (see ADR). ADR `2026-07-17-card-lifecycle-edit-controls.md`.
- 2026-07-17 — Holder lifecycle + archiving, phase 1 of 5. `is_active` boolean replaced by `status` (`lifecycle_status`) + trash metadata. `listHolderTypes` now shows `inactive` types (it previously hid them) and hides `archived` ones. Archiving a type cascades to all its live holders, tagging each with `archived_via_type_id`; restoring revives only those. Lifecycle is MASTER-only, matching every other holder type mutation. `deactivateHolderTypeAction` moved from `actions/holder-types.ts` to `actions/lifecycle.ts`. ADR `2026-07-17-card-lifecycle-archiving.md`.
