# Item register — audit programme 2026-09-18

Consolidated from four sources. Each underlying problem appears once, with every citation. Item ids are `W-nnn` (three digits); packet ids are `W-nn` (two digits).

**Sources.** `DR` = `_audit/2026-09-18-drift-cards-card-types-fields-validations.md` (F-n, §n). `PR` = `_audit/2026-09-18-process-review.md` (Rec n, §n). `TS` = `_audit/2026-09-18-tenant-scoping-audit.md` (V-n, §n). `FA` = foundation audit of 2026-09-18 (Task 4). **The FA report file `_audit/2026-09-18-foundation-audit.md` was never written**; its findings are carried here from the session record, cited as `FA <file>:<line>` against the original foundation file (`C` = constraint number in `04-constraints.md`). The drafts in `_audit/foundation-drafts/` embody its corrections.

**Areas.** code · tooling · module doc (modules and `docs/ENVIRONMENTS.md`) · foundation (`foundation/` and `CLAUDE.md`) · index · protocol (`UPDATE-PROTOCOL.md`, `decisions/README.md`, `TEMPLATE.md`, `OPEN.md`) · ADR.

**Disposition.** `W-nn` = packet · `DEFER` / `DROP` = PLAN §3 (awaiting veto) · `Q-n` = maintainer question, PLAN §6 · `P0` = maintainer action before packets.

## Totals

| Area | Items | → packet | DEFER | DROP | question / P0 |
| --- | --- | --- | --- | --- | --- |
| code | 36 | 21 | 14 | 0 | 1 |
| tooling | 4 | 4 | 0 | 0 | 0 |
| module doc | 37 | 29 | 5 | 2 | 1 |
| foundation | 36 | 32 | 0 | 0 | 4 |
| index | 5 | 4 | 0 | 1 | 0 |
| protocol | 4 | 4 | 0 | 0 | 0 |
| ADR | 10 | 6 | 1 | 3 | 0 |
| **total** | **132** | **100** | **20** | **6** | **6** |

"→ packet" counts W-030, which is folded into the acceptance criteria of W-24…W-30, and W-001, whose packet W-33 runs only if Q-2 allows it.

## Code

| id | source | class | sev | files | change | disp. |
| --- | --- | --- | --- | --- | --- | --- |
| W-001 | TS V-1 | CODE-DEVIATES | critical | `src/lib/api/auth.ts`, `src/app/api/cards/[code]/route.ts`, `…/actions/[actionDefinitionId]/execute/route.ts` | External API trusts `x-tenant-id`; return 404 in production until per-tenant keys exist | W-33 (Q-2) |
| W-002 | TS V-2; FA C4, C6 (CODE-DEVIATES) | CODE-DEVIATES | critical | `src/lib/actions/tenants.ts` | Delete the five `requireAuth`-only tenant admin actions | W-21 |
| W-003 | TS V-3; FA C27 | CODE-DEVIATES | critical | `src/lib/dal/actions.ts`, `src/lib/actions/actions.ts` | Action-definition create/update/deactivate scoped by tenant; refuse `is_system` | W-26 |
| W-004 | TS V-4; DR F-1 | CODE-DEVIATES | critical | `src/lib/dal/scan-validations.ts`, `src/lib/actions/scan-validations.ts` | Scan-validation create/update/deactivate/reorder scoped | W-25 |
| W-005 | TS V-5; DR F-1; FA C27 | CODE-DEVIATES | critical | `src/lib/dal/field-definitions.ts`, `src/lib/actions/card-types.ts` | Field-definition update/deactivate/`hasExistingValues` scoped; refuse `is_system` | W-24 |
| W-006 | TS V-6 | CODE-DEVIATES | high | `src/lib/dal/actions.ts` | `getActionsForCardType`, `getCompatibleFieldsForAction` scoped | W-26 |
| W-007 | TS V-6 | CODE-DEVIATES | high | `src/lib/dal/scan-validations.ts` | `getScanValidationsByCardType` scoped | W-25 |
| W-008 | TS V-6 | CODE-DEVIATES | high | `src/lib/dal/dashboard-settings.ts` | `getSummaryFieldsForCardType` scoped | W-28 |
| W-009 | TS V-6 | CODE-DEVIATES | high | `src/lib/dal/action-history.ts` | `getFilterableFieldDefinitions` scoped | W-30 |
| W-010 | TS V-6; DR F-1 | CODE-DEVIATES | high | `src/lib/dal/common-fields.ts` | `getCommonFieldDefinitions` scoped | W-30 |
| W-011 | TS V-6 | CODE-DEVIATES | high | `src/lib/dal/card-designs.ts` | `validateDesignAgainstCardType` scoped | W-29 |
| W-012 | TS V-7 | CODE-DEVIATES | high | `src/lib/dal/cards.ts` | `createCard` verifies the card type's tenant | W-24 |
| W-013 | TS V-8 | CODE-DEVIATES | high | `src/lib/dal/actions.ts` | `executeAction` loads the definition only for the card's own type | W-27 |
| W-014 | TS V-9 | CODE-DEVIATES | high | `src/lib/dal/card-designs.ts` | `linkDesignToCardType` verifies the card type; tenant in the existing-link check | W-29 |
| W-015 | TS V-10 | CODE-DEVIATES | high | `src/lib/dal/dashboard-settings.ts` | `setCardTypeSummaryFields` uses `tenantId` in DELETE and field check | W-28 |
| W-016 | TS V-11 | CODE-DEVIATES | high | `src/lib/dal/actions.ts` | `getActionLogs` filters `action_logs.tenant_id` | W-26 |
| W-017 | TS V-12 | CODE-DEVIATES | medium | `src/lib/auth.ts` | `tenantId` additional field gets `input: false` | W-22 |
| W-018 | TS V-13 | CODE-DEVIATES | medium | `src/lib/dal/actions.ts` | `executeAction` checks the card's tenant before any write | W-27 |
| W-019 | TS V-14 | CODE-DEVIATES | low | `src/lib/actions/account.ts` | Single-use departure-feedback update | DEFER |
| W-020 | TS V-15 | CODE-DEVIATES | low | `src/lib/actions/uploads.ts` | Verify upload `ownerId` for card/design kinds | DEFER |
| W-021 | TS V-16; DR F-21 (dead export) | CODE-DEVIATES | low | `src/lib/dal/field-values.ts`, `src/lib/dal/scan-validations.ts` | Delete five dead unscoped exports (script-caught by W-02) | W-31 |
| W-022 | TS V-17 | CODE-DEVIATES | low | `src/lib/dal/errors.ts`, `dal/cards.ts`, `dal/members.ts` | Keep tenant UUIDs out of user-facing messages | DEFER |
| W-023 | DR F-2 (Q2 resolved 2026-09-19: defect) | CODE-DEVIATES | high | `src/app/(dashboard)/cards/[code]/page.tsx` | Pass `stripCardPhotoKeys(raw)` to `CardDetailClient`; keep the signed copy for the design preview | W-32 |
| W-024 | DR F-14 | CODE-DEVIATES | low | `src/lib/validation/rules.ts` | Restore the hidden `boolean` / `date` entries as comments | DEFER |
| W-025 | FA C3 | CODE-DEVIATES | medium | `api/cards/[code]/route.ts`, `inputs/PhotoInput.tsx`, `actions/uploads.ts` | Card UUIDs reach the client | DEFER |
| W-026 | FA C23 | CODE-DEVIATES | low | `src/lib/dal/index.ts` | Barrel omits `field-value-sql`, `metadata-keys`, `photo-urls` | DEFER |
| W-027 | TS §7.2 | structural | — | schema + migration | Denormalise `tenant_id` onto the three transitive tables | Q-10 |
| W-028 | TS §7.2 | structural | — | DAL types | Branded verified card-type ids | DEFER |
| W-029 | TS §2, §7.1; FA 02:50 | CODE-DEVIATES | — | `dal/field-definitions.ts`, `dal/actions.ts` | `tenantId` into safe-by-caller functions | DEFER |
| W-030 | TS §7.4 | test gap | — | new `*.integration.test.ts` | Two-tenant denial tests for every fixed function | folded into W-24…W-30 |
| W-031 | DR §7 incidental | incidental | — | `src/components/cards/CardForm.tsx` | Typo "automaticamenteupda"; unused `MIN_LENGTH` | DEFER |
| W-032 | DR §7 incidental | incidental | — | `src/app/(dashboard)/card-types/[id]/page.tsx` | `ACTION_TYPE_META_DETAIL` lacks `toggle` | DEFER |
| W-033 | DR §7 incidental | incidental | — | `src/lib/actions/card-types.ts` | `UpdateCardTypeSchema.isActive` dead input | DEFER |
| W-034 | DR §7 incidental | incidental | — | `WizardStepIndicator.tsx`, `card-types/new/page.tsx` | "4-step" comments | DEFER |
| W-035 | DR §7 incidental | incidental | — | `src/lib/db/schema/access-control.ts` | Stale `log_type` docblock | DEFER |
| W-036 | DR F-17 note | incidental | — | `src/lib/snapshots/capture.ts` | Comment says four write paths | DEFER |

## Tooling

| id | source | class | sev | files | change | disp. |
| --- | --- | --- | --- | --- | --- | --- |
| W-037 | PR Rec 2 (+ task constraints) | tooling | — | `scripts/docs-check.sh` + data files, `package.json` | Docs checker: exact checks fail, heuristics warn | W-01 |
| W-038 | PR Rec 1, Rec 8 | tooling | — | `scripts/docs-check.sh` | `--since` mode and git-derived last-commit date | W-01 |
| W-039 | TS §7.2 | tooling | — | `scripts/dal-tenant-check.ts` + allow-list, `package.json` | DAL tenant-predicate checker (warn-only) | W-02 |
| W-040 | PR Rec 2 | tooling | — | `.githooks/pre-push`, `package.json`, `scripts/docs-check.runtime-values` | Pre-push hook | W-35 |

## Module doc

| id | source | class | sev | files | change | disp. |
| --- | --- | --- | --- | --- | --- | --- |
| W-041 | DR F-4 | DOC-STALE | medium | `modules/fields.md:13` | `getCommonFieldDefinitions` lives in `common-fields.ts` (no parameter list) | W-07 |
| W-042 | DR F-5 | DOC-STALE | medium | `modules/fields.md:139-143` | Rewrite "Used by" | W-07 |
| W-043 | DR F-6 | DOC-PHANTOM | medium | `modules/card-types.md:78` | `useCardTypeWizard.validate()` → `canAdvance` | W-12 |
| W-044 | DR F-7 | DOC-STALE | low | `modules/fields.md:27` | `PhotoRenderer` lives in `src/components/shared/` | W-07 |
| W-045 | DR F-8 | DOC-STALE | low | `modules/fields.md:45` | `default_value` is `text` | W-07 |
| W-046 | DR F-9 | DOC-STALE | low | `modules/fields.md:22` | No-rules types: `boolean`, `photo`, `select` | W-07 |
| W-047 | DR F-10 | DOC-STALE | low | `modules/fields.md:87` | Only the edit form consumes a signed URL | W-07 |
| W-048 | DR F-11 | DOC-STALE | low | `modules/fields.md:125` | Consumers of `getSelectOptions` | W-07 |
| W-049 | DR F-12 | DOC-STALE | low | `modules/validations.md:18,22` | `ScanValidationResult` is in `scan-validator.ts` | W-09 |
| W-050 | DR F-13 | DOC-STALE | low | `modules/validations.md:29` | DAL bullet: CRUD + `RULE_FIELD_TYPE_MAP`, no `validateScan` | W-09 |
| W-051 | DR F-15 | DOC-STALE | low | `modules/card-types.md:71` | Full-schema return shape | W-08 |
| W-052 | DR F-16; FA 01:246 | DOC-STALE | low | `modules/cards.md:186` | 15 operators (foundation copy via W-19) | W-08 |
| W-053 | DR F-17; PR §2.5 | DOC-STALE | low | `modules/cards.md:48,148` | Five write paths | W-08 |
| W-054 | DR F-18 | DOC-ABSENT | low | `modules/cards.md` Key files | Six files + one deprecation | W-13 |
| W-055 | DR F-19 | DOC-ABSENT | low | `modules/card-types.md` Edit flow | Wizard edit limits | W-13 |
| W-056 | DR F-20; FA 01:65 | DOC-STALE | low | `modules/validations.md:117` | Re-evaluation is `getCardByCodeAction` server-side | W-09 |
| W-057 | DR F-21 | DOC-ABSENT | low | `modules/validations.md` Key files | List the two missing test files | W-13 |
| W-058 | DR F-3; PR §2.5(a); FA | DOC-STALE | — | `modules/infrastructure.md:96,270` | Remove "Production stays on R2" and the region value | W-10 |
| W-059 | Q1 resolution | DOC-STALE | — | `modules/fields.md:84` | "R2/MinIO" → driver-neutral | W-07 |
| W-060 | FA (propagated `getCurrentTenant`) | DOC-PHANTOM | — | `modules/auth-tenants.md:13,73` | Remove the non-existent function | W-12 |
| W-061 | FA 01:287 (same fact) | DOC-STALE | — | `modules/infrastructure.md:11` | DB proxy has two drivers | W-10 |
| W-062 | DR F-3; PR §2.5(a), Rec 3 | DOC-STALE | — | `docs/ENVIRONMENTS.md` | R2 statements → S3; add dated «Hechos de producción» table | W-05 (Q-3) |
| W-063 | DR §5.1; PR Rec 6 | structure | — | `modules/cards.md` → `card-snapshots.md` | Split | W-16 (Q-1) |
| W-064 | DR §5.1; PR Rec 6 | structure | — | `modules/cards.md`, `card-types.md` → `lifecycle.md` | Split | W-17 (Q-1) |
| W-065 | DR §5.1; PR Rec 6 | structure | — | `modules/fields.md`, `infrastructure.md` → `photos.md` | Split | W-18 (Q-1) |
| W-066 | DR §5.1 | structure | — | `modules/validations.md` | Split form / scan validation | DEFER |
| W-067 | PR Rec 6 | structure | — | all modules | Trim existing Recent-changes entries | DEFER |
| W-068 | DR §5.2 | duplication | — | `fields.md` / `cards.md` | Photo-display duplicate | DEFER |
| W-069 | DR §5.2 | duplication | — | `fields.md` / `validations.md` | Select-options duplicate | DEFER |
| W-070 | DR §5.3 | DOC-ABSENT | — | new module | Design system has no owner module | DEFER |
| W-071 | DR §5.3 | DOC-ABSENT | — | `modules/auth-tenants.md` | Document the tenant-scoping rule (after the code fix) | W-34 |
| W-072 | PR Rec 7, §2.5(b) | protocol | — | all modules → `OPEN.md` | Move Open TODOs / Future considerations to `OPEN.md` | W-03 |
| W-073 | PR Rec 1, Rec 8 | protocol | — | all module headers | Drop `Last updated`; stamp audited modules `Last verified` | W-14 |
| W-074 | TS remediation × DR F-4 | DOC-STALE (future) | — | modules, foundation | Signatures after the code packets | W-34 |
| W-075 | DR §5.2 | duplication | — | `01-architecture.md`, `fields.md` | `field_definitions` described three times | DROP |
| W-076 | DR §5.2 | duplication | — | several | Snapshot / lifecycle copies | DROP |
| W-132 | DR F-3 recommended action | — | — | `docs/ENVIRONMENTS.md` (working tree) | Commit the maintainer's uncommitted S3 correction | P0 |

## Foundation (`foundation/` via drafts; `CLAUDE.md`)

| id | source | class | files | change | disp. |
| --- | --- | --- | --- | --- | --- |
| W-077 | FA 02:56, C1 | DOC-PHANTOM | `02-conventions.md`, `04-constraints.md` | `getCurrentTenant()` does not exist | W-19 |
| W-078 | FA 01:136-139 | DOC-PHANTOM | `01-architecture.md` | `FIELD_RENDERERS` / `FIELD_INPUTS` do not exist | W-19 |
| W-079 | FA 01:40 | DOC-PHANTOM | `01-architecture.md` | Pointer to a `history.md` TODO that is gone | W-19 |
| W-080 | FA 00:50; PR §2.5 | DOC-STALE | `00-overview.md` | `node@20` path | W-19 |
| W-081 | FA 00:60 | DOC-STALE | `00-overview.md` | `isActive = false` everywhere | W-19 |
| W-082 | FA 01:41 vs :242; DR §5.2 | DOC-STALE | `01-architecture.md` | `card_edit` "temporarily" excluded | W-19 |
| W-083 | FA 01:71 | DOC-STALE (unverified) | `01-architecture.md` | Barcode format list removed | W-19 |
| W-084 | FA 01:77 | DOC-STALE | `01-architecture.md` | `useExternalScanner` location | W-19 |
| W-085 | FA 01:86 | DOC-STALE | `01-architecture.md` | "Scan page" as operational entry | W-19 |
| W-086 | FA 01:28 | DOC-STALE | `01-architecture.md` | "only join table without soft delete" | W-19 |
| W-087 | FA 01:287 | DOC-STALE | `01-architecture.md` | `drizzle(neon())` only | W-19 |
| W-088 | FA 02:70-71; PR §2.5 | DOC-STALE | `02-conventions.md` | Photo stores a key; multi-select exists | W-19 |
| W-089 | FA 02:73 | DOC-STALE | `02-conventions.md` | `extractValue` argument order | W-19 |
| W-090 | FA 02:123, C20 | DOC-STALE | `02-conventions.md`, `04-constraints.md` | `--color-*` aliases removed 2026-06-07 | W-19 |
| W-091 | FA 02:38 | DOC-STALE | `02-conventions.md` | `ZodError` row | W-19 |
| W-092 | FA 03:23; PR §2.5 | DOC-STALE | `03-glossary.md` | Four log types | W-19 |
| W-093 | FA 03:29 | DOC-STALE | `03-glossary.md` | Operational entry points | W-19 |
| W-094 | FA 03:43 | DOC-STALE | `03-glossary.md` | Scan mode drives `/cards/scan` only | W-19 |
| W-095 | FA 03:53; PR §2.5 | DOC-STALE | `03-glossary.md` | `getCommonFieldDefinitions` signature (applied signature-free) | W-19 |
| W-096 | FA C9 | DOC-STALE | `04-constraints.md` | "never block" wording vs ADRs 03-09 / 03-15 | W-19 |
| W-097 | FA C25; DR F-3; PR §2.5 | DOC-STALE | `04-constraints.md` | R2 + runtime facts → cite `docs/ENVIRONMENTS.md` | W-19 |
| W-098 | FA C29 | DOC-STALE | `04-constraints.md` | `NEXT_PUBLIC_*` rule per ADR 08-26 | W-19 |
| W-099 | FA; PR §2.5, Rec 8 | DOC-STALE | 00, 02, 03, 04 | Wrong `Last updated` → `Last verified` | W-19 |
| W-100 | FA 02 error table | DOC-ABSENT | `02-conventions.md` | `FORBIDDEN_OPERATION` | W-19 |
| W-101 | FA C4 | DOC-ABSENT | `04-constraints.md` | ADR-covered guard exceptions | W-19 |
| W-102 | FA C6 | DOC-ABSENT | `04-constraints.md` | Account-deletion cascade exception | W-19 |
| W-103 | FA 01 §6 | DOC-ABSENT | `01-architecture.md` | `/api/auth/[...all]`, cron route | W-19 |
| W-104 | FA reduction; DR §5.2 | structure | all five | 48,850 → 28,215 B; §1 → Table / Module / Invariant | W-19 |
| W-105 | FA CLAUDE.md:24 | DOC-PHANTOM | `CLAUDE.md` | `getCurrentTenant()` | W-12 |
| W-106 | FA CLAUDE.md:39 | DOC-STALE | `CLAUDE.md` | `--color-*` aliases removed | W-11 |
| W-107 | FA CLAUDE.md:63; PR §2.3, Rec 8 | DOC-STALE | `CLAUDE.md` | "~2.5k tokens per task" | W-11 |
| W-108 | FA CLAUDE.md:29 (C9) | DOC-STALE | `CLAUDE.md` | "never block actions" wording | W-11 |
| W-109 | FA | AMBIGUOUS | `CLAUDE.md:31`, `01`, `04`, `infrastructure.md:71` vs `src/proxy.ts` | "No middleware" | Q-7 |
| W-110 | FA 03:11 | AMBIGUOUS | `03-glossary.md` | "Users can belong to multiple tenants" | Q-8 |
| W-111 | FA C4 | AMBIGUOUS | `04-constraints.md` | "guard before reading inputs" vs `uploads.ts`, `checkOwnMembershipStatusAction` | Q-9 |
| W-112 | FA | — | drafts | 28,215 B vs the < 24 KB target | Q-6 |

## Index

| id | source | class | files | change | disp. |
| --- | --- | --- | --- | --- | --- |
| W-113 | FA; PR §2.5 | DOC-STALE | `INDEX.md:5` | Delete the archiving banner | W-20 |
| W-114 | PR Rec 5; DR §4.3 | protocol | `INDEX.md` | 16 rows route to `decisions/` → modules | W-20 |
| W-115 | PR Rec 5; FA | DOC-ABSENT | `INDEX.md` | Rows for photos/storage, tenant scoping, member invitations / account deletion; disambiguate row 14 | W-20 |
| W-116 | PR Rec 5 | protocol | `INDEX.md:41-42` | Design-system rows → foundation 02 | W-20 |
| W-117 | FA INDEX:47 | DOC-PHANTOM | `INDEX.md:47` | Table→module map missing (true after W-19) | DROP |

## Protocol

| id | source | class | files | change | disp. |
| --- | --- | --- | --- | --- | --- |
| W-118 | PR §6, Answer 8; FA (UPDATE-PROTOCOL §2 "full schema lives in 01") | protocol | `UPDATE-PROTOCOL.md` | Rewrite per the process review, aligned to the checker | W-15 |
| W-119 | PR Rec 4 | protocol | `decisions/README.md`, `TEMPLATE.md`, `CLAUDE.md` | ADR bar, Decision ≤ 600 B, arc rule | W-15 (Q-5) |
| W-120 | PR Rec 7 | protocol | `docs/context/OPEN.md` | Create the dated open-items list | W-03 |
| W-121 | PR Rec 1, Answer 3 | protocol | `CLAUDE.md` | Session step: `pnpm docs:check --since` | W-15 |

## ADR

| id | source | class | files | change | disp. |
| --- | --- | --- | --- | --- | --- |
| W-122 | DR F-3 (Q1 resolved) | ADR | new `decisions/<date>-production-photo-storage-s3.md` | Superseding ADR: production storage is S3 | W-06 |
| W-123 | DR §4.1 | ADR | `2026-04-27-…`, `2026-09-05-…` Status lines | Mark the R2 clauses superseded | W-06 |
| W-124 | DR §4.1; PR §2.2 | ADR | `2026-08-28-card-snapshots-write-path.md` Status line | Mark the `updateCardCode` clause superseded | W-06 |
| W-125 | DR §4.1; PR §2.5 | ADR | `OPEN.md`, new ADR | 04-27 weekly janitor never built | W-03, W-06 |
| W-126 | DR §4.1 | ADR | new ADR | 04-27 "signed GETs in the page payload" superseded by the stable-route arc | W-06 |
| W-127 | DR §4.1 | ADR | `OPEN.md` | 08-02 follow-up: `/archived` links without an origin | W-03 |
| W-128 | DR §4.2; PR Rec 4 | ADR | `decisions/` | Merge existing ADRs into arcs | DEFER |
| W-129 | DR §4.1 | ADR | `2026-06-07-…` | Exception list incomplete | DROP |
| W-130 | PR §2.2 | ADR | `2026-07-09-…` | Edited after creation | DROP |
| W-131 | PR §2.2 | ADR | `04-25-resend`, `07-17-edit-controls` | Fail the ADR bar | DROP |

## Conflicts resolved while consolidating

| Conflict | Resolution | Source opened? |
| --- | --- | --- |
| DR F-21 lists `getRawScanValidationsByCardType` in Key files; TS V-16 deletes it | Code deletes it (W-31); the doc lists only the tests (W-13) | no |
| FA W-095 writes `getCommonFieldDefinitions(cardTypeIds)`; TS V-6 changes the signature to take `tenantId` | Doc packets name the function without a parameter list (W-07, W-19); W-34 syncs signatures after the code lands | no |
| DR F-3 / FA C25 said R2; established fact is S3 (Q1) | Values move to `docs/ENVIRONMENTS.md` only; the new ADR records the reversal | `docs/ENVIRONMENTS.md` read to quote exact text |
| DR §4.1: `08-28-write-path` clause superseded by the read-path ADR | Accepted as stated; only the Status line is annotated | ADR grepped for `updateCardCode` to quote the clause |
| DR F-15 shape | Corrected text needs the current signature | `src/lib/dal/card-types.ts:110-131` read |
| DR F-12, F-18, F-21 replacement text | Needed exact export names | `validation/types.ts`, `scan-validator.ts`, `CardStatusBadge.tsx`, `lifecycle-labels.ts`, `mergeFieldColumns.ts`, test `describe` names grepped |
| W-021 / W-026 barrel | Confirmed current barrel content | `src/lib/dal/index.ts` read |
| W-002, W-017, W-023 packet text | Confirmed the lines the packets quote | `actions/tenants.ts`, `src/lib/auth.ts:38-54`, `cards/[code]/page.tsx:88-98,140-160,230-240`, `src/proxy.ts` read |

## Script-found items

Appended by W-04 from `docs/context/_work/docs-check-initial.txt` as `S-n · <checker line> · <disposition>`.

Source: a fresh run on 2026-09-19 after W-03 (same findings as the initial file; line numbers shifted in `infrastructure.md`). Dropped as owned elsewhere: `auth-tenants.md:13` `getCurrentTenant` (W-12); `infrastructure.md:256` C10 and C13, the 2026-09-05 Recent-changes entry (W-10). No `C1` lines. Findings in `cards.md` / `fields.md` went to `OPEN.md` only (item 6).

- S-1 · WARN C2 docs/context/modules/actions.md:19 DashboardView not found in src/components/dashboard/ActiveCardZone.tsx · ignored (cross-reference to the parent)
- S-2 · WARN C2 docs/context/modules/actions.md:19 is_operator_visible not found in src/components/dashboard/ActiveCardZone.tsx · ignored (DB column)
- S-3 · WARN C2 docs/context/modules/actions.md:20 action_type not found in src/lib/action-strategies/compute-new-value.ts · ignored (DB enum; the file switches on `actionType`)
- S-4 · WARN C2 docs/context/modules/card-designs.md:21 nextDynamic not found in src/app/(dashboard)/card-designs/[id]/edit/page.tsx · phantom removed → OPEN
- S-5 · WARN C2 docs/context/modules/card-designs.md:33 getAbsolutePosition not found in src/components/card-designs/editor/TextEditOverlay.tsx · ignored (Konva method, called in `EditorCanvas.tsx`)
- S-6 · WARN C2 docs/context/modules/card-designs.md:36 buildMockPreviewData not found in src/components/card-designs/CardDesignPreviewModal.tsx · fixed (the `mock-preview-data.ts` bullet already names it)
- S-7 · WARN C2 docs/context/modules/dashboard.md:22 getTenantById not found in src/app/(dashboard)/dashboard/page.tsx · stale token removed → OPEN (the page no longer calls it; no bullet added)
- S-8 · WARN C2 docs/context/modules/dashboard.md:23 getActivityFeed not found in src/app/(dashboard)/dashboard/actions.ts · fixed (the `activity-feed.ts` bullet already names it; `actions.ts` exports only `lookupCard`)
- S-9 · WARN C2 docs/context/modules/dashboard.md:26 DashboardView not found in src/components/dashboard/DashboardSearchBar.tsx · ignored (cross-reference to the parent)
- S-10 · WARN C2 docs/context/modules/dashboard.md:29 ActiveCardZone not found in src/components/shared/PhotoRenderer.tsx · ignored (cross-reference to a consumer)
- S-11 · WARN C2 docs/context/modules/dashboard.md:29 DynamicFieldRenderer not found in src/components/shared/PhotoRenderer.tsx · ignored (cross-reference to a consumer)
- S-12 · WARN C2 docs/context/modules/dashboard.md:31 getFeedSummaryFieldConfig not found in src/components/dashboard/ActivityFeedEntryRow.tsx · fixed (the `dashboard-settings.ts` bullet already names it and its photo exclusion)
- S-13 · WARN C2 docs/context/modules/history.md:16 HistoryTableRow not found in src/lib/cards/return-origin.ts · ignored (cross-reference to a consumer)
- S-14 · WARN C2 docs/context/modules/infrastructure.md:40 PhotoRenderer not found in src/lib/storage/photo-routes.ts · ignored (cross-reference to a consumer)
- S-15 · WARN C2 docs/context/modules/infrastructure.md:44 CRON_SECRET not found in vercel.json · ignored (env var name)
- S-16 · WARN C2 docs/context/modules/scanning.md:15 useExternalScanner not found in src/components/dashboard/DashboardView.tsx · ignored (negative claim)
- S-17 · WARN C2 docs/context/modules/scanning.md:16 DashboardView not found in src/components/dashboard/DashboardSearchBar.tsx · fixed (the `DashboardView.tsx` bullet says it receives the code)
- S-18 · WARN C2 docs/context/modules/scanning.md:22 scan_mode not found in src/app/(dashboard)/cards/scan/page.tsx · ignored (DB column; the page reads `scanMode`)
- S-19 · WARN C2 docs/context/modules/scanning.md:30 DashboardView not found in src/hooks/useExternalScanner.ts · stale token removed → OPEN (`DashboardView` does not mount the hook)
- S-20 · WARN C2 docs/context/modules/scanning.md:30 ScanClient not found in src/hooks/useExternalScanner.ts · fixed (the `ScanClient.tsx` bullet already names the hook)
- S-21 · WARN C13 docs/context/modules/infrastructure.md:71 path not found: src/middleware.ts · OPEN
- S-22 · WARN C13 docs/context/modules/infrastructure.md:258 path not found: scripts/pull-neon-db.sh · OPEN
