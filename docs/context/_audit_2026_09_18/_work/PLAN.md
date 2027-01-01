# Remediation plan — audits of 2026-09-18

Written 2026-09-19 against `main` @ `cc8e85a`. Nothing here has been executed. Each `W-nn.md` in this directory is a complete prompt for one fresh session; `REGISTER.md` is the consolidated list of 132 items the packets come from.

**Input gap.** The foundation audit report (`_audit/2026-09-18-foundation-audit.md`) was never written; that session stopped after the drafts. Its findings are carried in `REGISTER.md` from the session record, and the drafts in `_audit/foundation-drafts/` embody its corrections. Nothing in this plan depends on the missing file, but the audit trail for the foundation changes is the register plus the drafts, not a report.

## 0. Before the first packet (maintainer)

- **P0.1** Commit or stash the working-tree edits (`docs/ENVIRONMENTS.md`, `package.json`, `scripts/demo/*`). The `ENVIRONMENTS.md` edit is the S3 correction the drift audit asked to commit (register W-132). Commit `docs/context/_audit/` and `docs/context/_work/` too: packets append to `_work/REGISTER.md` and reference both by path.
- **P0.2** Work on a branch, e.g. `git switch -c audit-remediation`. Every packet lands as exactly one commit, so any packet reverts with `git revert <sha>`.
- **P0.3** Answer the questions in §6. Q-1, Q-2, Q-3 and Q-5 gate packets; the others do not. Write each answer under its question.
- **P0.4** For code packets: Docker running (`docker compose --profile db up -d`, `pnpm db:setup` once).
- Run one packet per session, one at a time, in the order below. Paste the whole `W-nn.md` as the prompt.

## 1. Execution order and dependency graph

1. **P0** (above).
2. **W-01**, **W-02** — the two checkers. They must exist before any correction: W-04 merges W-01's findings on the whole tree into this pass, and W-23 … W-31 use W-02 as acceptance.
3. **Documentation stream**: W-03 → W-04 → W-05 → W-06 → W-07, W-08, W-09 (any order) → W-10 → W-11 → W-12 → W-13 → W-14 → W-15 → W-16 → W-17 → W-18 → W-19 → W-20.
4. **Code stream**, interleaved freely with step 3 (still one packet at a time): W-21, W-22, W-32 at any point; W-23, then W-24, W-25, W-26, W-28, W-29, W-30 in any order; W-27 after W-26; W-31 after W-25; W-33 only when Q-2 allows it.
5. **W-34** after both streams (it documents what the code packets changed).
6. **W-35** last (the hook installs only on a tree where `docs:check` passes).

Every packet depends only on lower-numbered packets, so running W-01 → W-35 in numeric order is itself a valid order. The table is authoritative; the diagram below is a simplified view.

| Packet | Requires |
| --- | --- |
| W-01 | P0 |
| W-02 | P0 |
| W-03 | W-01 |
| W-04 | W-01, W-03 |
| W-05 | P0, Q-3 |
| W-06 | W-01, W-05 |
| W-07 | W-01, W-03 |
| W-08 | W-01, W-03 |
| W-09 | W-01, W-03 |
| W-10 | W-01, W-03, W-05, W-06 |
| W-11 | W-01 |
| W-12 | W-01, W-03, W-11 |
| W-13 | W-01, W-03, W-08, W-09, W-12 |
| W-14 | W-01, W-03, W-07, W-08, W-09, W-12, W-13 |
| W-15 | W-01, W-03, W-11, W-12, W-14, Q-5 |
| W-16 | W-08, W-13, W-14, W-15, Q-1 |
| W-17 | W-12, W-13, W-14, W-16, Q-1 |
| W-18 | W-04, W-07, W-10, W-14, W-17, Q-1 |
| W-19 | W-01, W-05, W-16, W-17, W-18 |
| W-20 | W-01, W-16, W-17, W-18, W-19 |
| W-21 | P0 |
| W-22 | P0 |
| W-23 | W-02 |
| W-24, W-25, W-26, W-28, W-29, W-30 | W-02, W-23 |
| W-27 | W-02, W-26 |
| W-31 | W-02, W-25 |
| W-32 | P0 |
| W-33 | Q-2 |
| W-34 | W-16, W-17, W-18; each of W-21 … W-33 landed or vetoed |
| W-35 | W-01, W-02, W-05, W-19, W-20, W-34 |

```mermaid
graph LR
  W01[W-01] --> W03[W-03] --> W04[W-04]
  W03 --> W07[W-07] & W08[W-08] & W09[W-09]
  W05[W-05] --> W06[W-06] --> W10[W-10]
  W11[W-11] --> W12[W-12] --> W13[W-13]
  W08 & W09 --> W13
  W07 & W08 & W09 & W12 & W13 --> W14[W-14] --> W15[W-15] --> W16[W-16] --> W17[W-17] --> W18[W-18]
  W04 & W07 & W10 --> W18
  W05 & W18 --> W19[W-19] --> W20[W-20]
  W02[W-02] --> W23[W-23] --> W24[W-24] & W25[W-25] & W26[W-26] & W28[W-28] & W29[W-29] & W30[W-30]
  W26 --> W27[W-27]
  W25 --> W31[W-31]
  W21[W-21] & W22[W-22] & W32[W-32] & W33[W-33] --> W34[W-34]
  W24 & W27 & W28 & W29 & W30 & W31 & W20 --> W34
  W34 --> W35[W-35]
```

**Cycles found and how they were broken.**
- *Anti-scope clause needs `OPEN.md`; `OPEN.md` is created by W-03.* W-01 and W-02 run first, so every packet appends to `docs/context/_work/FOUND.md` when `OPEN.md` does not exist; W-03 folds that file in.
- *The lifecycle split must point into `foundation/01-architecture.md`, whose sections W-19 renumbers, and W-19 must point at the modules the split creates.* W-17 cites the foundation section by name ("the lifecycle section"), never by number, so it is true before and after W-19; W-19 then runs after the splits.
- *The size check fails hard, but W-13 and W-34 legitimately add text to modules already over the cap.* The checker uses a lower-only baseline; a packet that grows a file on purpose raises that one entry in the same commit and says so. Growth becomes a visible, reviewed act instead of a failing hook.
- *Doc corrections would restate signatures the tenant fixes are about to change* (`getCommonFieldDefinitions` in F-4 and the glossary). The doc packets name those functions without a parameter list; W-34 syncs every signature after the code lands. Code packets never touch docs.
- *The protocol wants to mention the hook; the hook needs a tree that passes the checker.* The protocol (W-15) says "run `pnpm docs:check`" and never mentions the hook; the hook (W-35) comes last.

Structural changes and line references: every correction to `cards.md`, `card-types.md`, `fields.md`, `validations.md` and `infrastructure.md` (W-07 … W-13) lands before the splits (W-16 … W-18), and every packet quotes the exact current text and tells the executor to locate it by text, so shifted line numbers never break an item.

## 2. Packets

| Packet | Title | Model | Items | What it buys |
| --- | --- | --- | --- | --- |
| W-01 | Build `scripts/docs-check.sh` | Sonnet 5 | 6 | Wrong paths, oversize modules, ADR routing and open-item sections caught at push time; exact checks fail, heuristics warn |
| W-02 | Build `scripts/dal-tenant-check.ts` | Sonnet 5 | 4 | A missing tenant predicate becomes visible; the acceptance signal for every tenant packet |
| W-03 | Create `OPEN.md`, migrate module TODOs | Sonnet 5 | 16 | One dated list; 20 scattered items moved; five "None" sections gone |
| W-04 | Checker findings in the unaudited modules | Sonnet 5 | generated | The eight unaudited modules get the audited class of fixes in the same pass |
| W-05 | `ENVIRONMENTS.md`: S3, production-facts table | Sonnet 5 | 9 | Runtime facts in one dated place; no R2 claim left in the env reference |
| W-06 | ADR: production photo storage is S3 | Haiku 4.5 | 4 | ADR record matches production; three false ADR clauses marked |
| W-07 | `fields.md`: eight stale claims | Haiku 4.5 | 8 | Sessions stop being sent to wrong files and functions |
| W-08 | `cards.md` / `card-types.md`: four stale claims | Haiku 4.5 | 4 | Counts and return shapes correct |
| W-09 | `validations.md`: three stale claims | Haiku 4.5 | 3 | Key files point at the right source files |
| W-10 | `infrastructure.md`: storage and DB driver | Haiku 4.5 | 3 | No module claims R2 production or a single DB driver |
| W-11 | `CLAUDE.md`: three stale rules | Haiku 4.5 | 3 | Session guide matches the ADRs; the 10× token claim is gone |
| W-12 | Remove phantom references | Haiku 4.5 | 4 | No doc names `getCurrentTenant()` or `useCardTypeWizard.validate()` |
| W-13 | Document what is absent | Haiku 4.5 | 3 | Missing files and wizard limits documented |
| W-14 | Module headers | Haiku 4.5 | 2 | Headers say what was verified and when; `--since` works |
| W-15 | Revised protocol and ADR rules | Haiku 4.5 | 6 | A protocol the checker enforces; rule of evidence; Decision ≤ 600 B |
| W-16 | Split `card-snapshots` | Sonnet 5 | 4 | Card tasks stop loading snapshot docs; snapshots get an owner |
| W-17 | Split `lifecycle` | Sonnet 5 | 5 | The lifecycle service gets an owner module |
| W-18 | Split `photos` | Sonnet 5 | 5 | The photo pipeline gets an owner; `fields` and `infrastructure` shrink |
| W-19 | Apply the foundation drafts | Haiku 4.5 | 3 | Foundation 48.9 KB → about 28.3 KB, every claim verified |
| W-20 | Rewrite `INDEX.md` | Haiku 4.5 | 5 | Routes to specifications only; covers photos, tenancy, invitations |
| W-21 | Delete the `requireAuth`-only tenant actions | Sonnet 5 | 3 | Closes "any signed-in user can delete any tenant" |
| W-22 | Tenant claim is server-only | Opus 5 | 2 | The claim every guard trusts is no longer client-writable |
| W-23 | Tenant-scope helper | Opus 5 | 3 | One predicate for the card-type child tables |
| W-24 | Field definitions and `createCard` | Opus 5 | 7 | Cross-tenant field edits and foreign-type cards refused |
| W-25 | Scan validations | Opus 5 | 7 | No foreign rule can block another tenant's scans |
| W-26 | Action definitions and the action log | Opus 5 | 8 | No foreign auto-action; logs readable only by their tenant |
| W-27 | `executeAction` | Opus 5 | 3 | A foreign action definition can no longer run on a card |
| W-28 | Summary-field configuration | Opus 5 | 4 | A tenant's feed configuration cannot be erased by another |
| W-29 | Card-design links | Opus 5 | 4 | No invisible foreign links on another tenant's card type |
| W-30 | Field-filter reads | Opus 5 | 4 | Closes the read that harvests child UUIDs |
| W-31 | Dead unscoped exports | Sonnet 5 | 2 | Five unscoped functions nobody calls are gone |
| W-32 | Card detail photo hand-off | Sonnet 5 | 2 | No bearer URL crosses to `CardDetailClient` |
| W-33 | External API off in production | Opus 5 | 2 | The header-trusting API is closed until API keys exist (needs Q-2) |
| W-34 | Sync docs with the code fixes | Sonnet 5 | 6 | Docs match the fixed code; the tenant rule is written down |
| W-35 | Pre-push hook | Haiku 4.5 | 3 | The checker runs on every push |

**Must not be delegated below Opus**: W-22 … W-30 and W-33. A tenant-scoping fix is silent when wrong: the tests pass for the cases the executor thought of, no screen breaks, and a missing predicate looks exactly like a present one in a skim. W-27 also sits on the door path every operational scan runs. W-21 and W-31 are exceptions on purpose: they only delete code, and a grep plus the compiler prove them.

## 3. Triage — PROPOSAL, awaiting the maintainer's veto

**Rule, as proposed:** everything a script catches gets fixed; every `critical` and `high` gets fixed; a remaining `low` is fixed only if it sits in a file another packet already opens; everything else goes to `OPEN.md` as a dated deferred item.

**Kept, with four amendments:**
1. "A script catches it" means a FAIL or WARN of `docs-check.sh` or a warning of `dal-tenant-check.ts` once they exist. That is why W-04 and W-31 exist.
2. A `low` never rides on a tenant-scoping packet, even when the file is open (V-17 in `dal/cards.ts`, the dead `isActive` input in `actions/card-types.ts`). Those diffs stay minimal so review and revert stay cheap.
3. The proposed rule is silent on `medium`. Tenant-isolation mediums (V-12, V-13) are fixed, because that class fails silently. Documentation mediums (F-4, F-5, F-6) sit in files W-07 and W-12 open anyway. The one remaining code medium, card UUIDs reaching the client (constraint #3), is deferred: it needs a decision on upload owner ids.
4. Everything inside the foundation drafts is applied whatever its severity: the work is done and W-19 is a copy.

Structural recommendations (checkers, `OPEN.md`, the splits, the index contract, headers, the protocol) are not findings with a severity. They are the programme, so they are in by default; they appear below only where a report itself says "later".

### DROP (awaiting veto)
- **W-075** `field_definitions` described in three places — W-19 removes the foundation copy; the module Data model plus the schema docblock is the sanctioned pair.
- **W-076** Snapshot and lifecycle text in several places — resolved by W-16, W-17 and W-19; the remaining copies are ADRs, which are history.
- **W-117** `INDEX.md:47` points to a table→module map that does not exist — it exists once W-19 lands; W-20 keeps the pointer.
- **W-129** ADR `2026-06-07`'s inline-style exception list is incomplete — ADR bodies are immutable and the principle holds in code.
- **W-130** ADR `2026-07-09` was edited after creation — cannot be undone; W-15's rules prevent a repeat.
- **W-131** ADRs `2026-04-25-resend-email-provider` and `2026-07-17-card-lifecycle-edit-controls` fail the ADR bar — historical; the bar binds new ADRs from W-15 on.

### DEFER to `OPEN.md` (awaiting veto)
- **W-019** Departure-feedback overwrite by `fid` (V-14, low) — `account.ts` is opened by no packet; no tenant data is exposed.
- **W-020** Upload `ownerId` unchecked (V-15, low) — stays under the caller's own prefix; `uploads.ts` opened by no packet.
- **W-022** Tenant UUID in error messages (V-17, low) — its one open file is opened only by a tenant packet (amendment 2).
- **W-024** Hidden `boolean` / `date` rule entries deleted rather than commented out (F-14, low) — cosmetic; validators and tests keep the substance.
- **W-025** Card UUIDs reach the client (constraint #3, medium) — needs a decision on draft-upload owner ids.
- **W-026** Barrel omits three DAL modules (constraint #23, low) — re-exporting `photo-urls` pulls `@/lib/storage` into every barrel importer; check the bundle first.
- **W-028** Branded verified card-type ids — hardening beyond the fix; revisit once `dal:check` has stayed clean.
- **W-029** `tenantId` into the three safe-by-caller DAL functions — safe today; allow-listed with evidence.
- **W-031** `CardForm.tsx` typo and unused import — low; file opened by no packet.
- **W-032** `toggle` missing from `ACTION_TYPE_META_DETAIL` — low; file opened by no packet.
- **W-033** Dead `isActive` input in `UpdateCardTypeSchema` — low; its file is opened only by a tenant packet (amendment 2).
- **W-034** "4-step" wizard comments — low; comments only.
- **W-035** Stale `log_type` schema docblock — low; schema file opened by no packet. First low to pick up: the new foundation sends readers to schema docblocks.
- **W-036** `capture.ts` comment says four write paths — low; comment only.
- **W-066** Split `validations.md` — the size ratchet holds it; the process review does not name it.
- **W-067** Trim existing Recent-changes entries — needs editorial judgment per entry; the ≤ 3-line rule binds new entries from W-15.
- **W-068** Photo-display duplicate (`photos.md` / `cards.md`) — merging two near-verbatim texts needs judgment; W-18 puts them one link apart.
- **W-069** Select-options duplicate (`fields.md` / `validations.md`) — same reason.
- **W-070** Design-system module — a new module needs the maintainer's approval; foundation 02 and constraints #16–#20 cover the rules meanwhile.
- **W-128** Merge existing ADRs into arcs — the process review says "not in a hurry"; a one-off task carrying every alternative.

## 4. Seed content for `docs/context/OPEN.md`

W-03 creates the file with exactly this text. If a DROP or DEFER item above is vetoed, edit this section before W-03 runs.

````markdown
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

### Found while executing packets

## Done
````

## 5. Definition of done

The programme is finished, and `_audit/` and `_work/` can be archived, when all of the following hold on the branch:

1. Each of W-01 … W-35 has landed as its own commit, or is recorded below as vetoed or blocked with a dated `OPEN.md` line saying why.
2. `pnpm docs:check` exits 0, and `git config --get core.hooksPath` prints `.githooks` with `.githooks/pre-push` running it.
3. `pnpm dal:check` prints no warning; every exception is in `scripts/dal-tenant-check.allow` with its evidence.
4. `pnpm exec tsc --noEmit`, `pnpm lint` and `pnpm test` pass.
5. Every line under «Known defects with a remediation packet» in `OPEN.md` is ticked under «Done» with a commit sha, or re-dated by the maintainer as deferred.
6. Every question in §6 has a written answer; every answer that implies work has a landed packet or a dated `OPEN.md` line.
7. These print nothing:
   - `git grep -n 'getCurrentTenant' -- CLAUDE.md docs/context/foundation docs/context/modules docs/context/INDEX.md`
   - `git grep -n 'decisions/' -- docs/context/INDEX.md`
   - `git grep -nE 'Production stays on R2|R2 in production|R2 real|Producción usa .r2.' -- docs ':!docs/context/decisions' ':!docs/context/_audit' ':!docs/context/_work'`

Then archive the programme in one commit. Done on 2026-09-22 by the maintainer, who consolidated both trees into `docs/context/_audit_2026_09_18/` (the reports at its root, `_work/` and `foundation-drafts/` inside); `OPEN.md`'s references were re-pointed there. The merge to `main` is the maintainer's last step.

## 6. Questions for the maintainer, and what could not be packetized

Write the answer under each question. Q-1, Q-2, Q-3 and Q-5 gate packets.

**Q-1 · Approve three new modules: `card-snapshots`, `lifecycle`, `photos`?** (gates W-16, W-17, W-18; `CLAUDE.md` requires asking before creating a module)
- (a) Yes, all three. (b) Only some — the vetoed splits and their INDEX rows are dropped, and W-19 / W-20 keep the old module names for them. (c) None.
- Recommendation: (a). All three seams come from the drift audit §5.1; each has no owner today.
- Answer:A

**Q-2 · Does anything call `/api/cards/*` in production?** (gates W-33)
- (a) No → run W-33: both routes return 404 in production until per-tenant API keys exist. (b) Yes → skip W-33; the permanent fix (API keys) needs a design and an ADR before any packet.
- Recommendation: (a) if no reader device or integration uses it. Any holder of one tenant UUID can read every card of that tenant and execute its actions today.
- Answer:a

**Q-3 · Production S3 bucket name and region, for «Hechos de producción»?** (gates W-05)
- (a) Give them here. (b) Allow the executor to read `S3_BUCKET` and `S3_REGION` from `.env.prod` (it stops if either is blank: Vercel marks the bucket Sensitive).
- Recommendation: (a); `.env.prod` may not hold the bucket.
- Answer:bucket name:aws-s3-acs-473090859996-eu-south-2-an region:eu-south-2

**Q-4 · One sentence: why did production move from R2 to S3?** (optional, used by W-06)
- Without an answer the new ADR says the reason was not recorded.
- Answer:move to S3 due to problems in R2 cloudflare

**Q-5 · Adopt "one ADR per arc, append-only phases"?** (gates W-15; process review Rec 4)
- (a) Yes → W-15 variant A, including the one-line change to `CLAUDE.md`'s "never edit ADRs" rule. (b) No → variant B: one file per decision, as today; only the 600-byte Decision limit and the bar exclusions are added.
- Recommendation: (a). 32 of 47 ADRs are phases of an arc, and the ADR corpus is as large as the modules.
- Answer:a

**Q-6 · The foundation drafts total 28,215 B; the foundation audit's target was under 24 KB. Accept?**
- (a) Accept; the size ratchet stops growth. (b) Commission a tightening pass (editorial judgment; not packetizable as exact edits).
- Recommendation: (a). The cut is already 42 %, all 29 constraints intact.
- Answer:a

**Q-7 · `src/proxy.ts` versus "no middleware".** `CLAUDE.md`, `01-architecture.md`, `04-constraints.md` and `infrastructure.md` say `src/middleware.ts` does not exist and auth is page-level only. `src/proxy.ts` (the Next 16 middleware file) redirects cookie-less requests under `/dashboard/:path*` to `/login`; it authorises nothing. No ADR mentions it.
- (a) Document it as sanctioned: a cookie-presence redirect only, authorisation stays in the page guards (docs change, plus a short ADR). (b) Remove it (code change). (c) Leave as is.
- Recommendation: (a). The rule's intent (no auth logic in middleware) holds; only its wording is wrong.
- Answer:a
- **Resolved 2026-09-22** (`2939b50`): ADR `2026-09-22-proxy-cookie-redirect.md` fixes the scope; `CLAUDE.md`, `foundation/01` §4, `foundation/02` (Auth invariants + Forbidden), `modules/infrastructure.md` and `modules/auth-tenants.md` now name `src/proxy.ts` instead of asserting a missing file. Behaviour verified against `pnpm dev`: no cookie → the proxy answers 307; bogus cookie → the `(dashboard)` layout does. Clears two C13 false positives.

**Q-8 · "Users can belong to multiple tenants" (`03-glossary.md`).** The schema allows several `tenant_members` rows per user, and two code paths create them; the session carries one `user.tenant_id` and there is no tenant switcher.
- (a) Keep the sentence and add "the session carries one tenant; there is no switcher". (b) One tenant per user is the product rule: change the doc and consider a uniqueness constraint.
- Recommendation: (a), which describes today's system.
- Answer:a
- **Resolved 2026-09-22** (`2939b50`): the clause is in `foundation/03-glossary.md` «Member». `tenant_members` keeps its `(tenant_id, user_id)` unique key, so several rows per user stay legal; five call sites create them and no switcher exists.

**Q-9 · Constraint #4 says every Server Action guards "before reading inputs".** `requestPhotoUploadUrlAction` / `confirmPhotoUploadAction` parse Zod before their `authorizeFor` guard, and `checkOwnMembershipStatusAction` reads the session directly with no role guard.
- (a) Reword to "before touching data", and list `checkOwnMembershipStatusAction` among the documented exceptions. (b) Reorder the upload actions to guard first and add a guard to the membership check.
- Recommendation: (a); parsing untrusted input before authorising reads no data.
- Answer:a
- **Resolved 2026-09-22** (`2939b50`): constraint #4 now reads «before touching data», allows the upload actions' parse-first order (verified at `src/lib/actions/uploads.ts:166,208`) and names `checkOwnMembershipStatusAction` as guard-free by design.

**Q-10 · Denormalise `tenant_id` onto `field_definitions`, `action_definitions`, `scan_validations`?** (tenant audit §7.2; one migration, backfilled from `card_types`)
- (a) Yes, after W-23 … W-30 land. (b) No; the helper and `dal:check` are enough.
- Recommendation: decide after W-30; deferred in `OPEN.md` until then.
- Answer:follow recommendation
- **Postponed 2026-09-22** by the maintainer, with W-23…W-30 landed. The `assertCardTypeInTenant` helper and `pnpm dal:check` (0 warn, 3 allow-listed) hold the invariant meanwhile. The `OPEN.md` line carries the date.

**Q-11 · Is "`S3_BUCKET` can be blank in `.env.prod`" still open after the 2026-09-16 `vercel env pull`?** W-03 migrates it as open; tick it if not.
- Answer:.env.prod it is gitignored, so  there is not reason to hide this information
- **Resolved 2026-09-22**: `.env.prod` now carries `S3_BUCKET`, `S3_REGION` and the S3 credentials; all three plus the database host were compared against «Hechos de producción» and match. `docs/ENVIRONMENTS.md` re-stamped to 2026-09-22 and its FAQ answer corrected; the `OPEN.md` item is ticked.

**Could not be packetized, and why**
- **Per-tenant API keys for `/api/cards/*`** (V-1 permanent fix): a design and an ADR are needed before any packet can state exact changes.
- **The fallback if `input: false` also blocks the server's own tenant write** (W-22): writing `user.tenant_id` directly and refreshing the cached session is a design choice; W-22 stops and records it if it happens.
- **Q-7, Q-8, Q-9**: each is a maintainer decision between documented intent and code; a packet follows the answer.
- **Rows already written across tenants in production** (V-7 … V-10 leave orphan rows if anyone exploited them): finding them needs production queries, which no packet may run.
- **A tightening pass on the foundation drafts** (Q-6 (b)) and **the deferred merges and trims** (W-067, W-068, W-069, W-128): each needs editorial judgment a packet cannot supply as exact text.
- **The foundation audit report itself**: writing it is audit work, not remediation. If an archived report is required, it has to be produced separately from `REGISTER.md` and the drafts.
