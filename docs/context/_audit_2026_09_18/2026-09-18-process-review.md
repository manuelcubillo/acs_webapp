# Process review — documentation and development process (Phase 1.5)

**Date**: 2026-09-18 · **Scope**: read-only; evidence from `git log` (61 commits, 2026-03-01 → 2026-09-16), the Phase 1 drift audit, `CLAUDE.md`, `docs/context/{INDEX,UPDATE-PROTOCOL,README}.md`, `decisions/{README,TEMPLATE}.md`, all five `foundation/` files, module front-matter + `Open TODOs` + `Recent changes`, and the front-matter + `Decision` of all 47 ADRs. Token figures are bytes ÷ 4; dense identifier-heavy markdown tokenises 10–20 % worse, so treat them as floors.

---

## 1. Verdict

**Not sustainable as-is.** The protocol is executed on almost every feature commit (26 of 33 source commits since it exists, 99.4 % of source lines), so the documents are not neglected — they are wrong at the moment they are written (10 of the 13 `DOC-STALE` claims in the audited batch were never true, and three ADRs contradict the commit that introduced them) and nothing ever re-reads them (0 documentation-only commits in five months; no field records a check). The single deciding change is a `Last verified @ <sha>` stamp backed by a script that lists which `Key files` changed since, so that verification happens on demand when a session needs a module instead of by a discipline the maintainer's cadence cannot sustain.

---

## 2. Measurements

### 2.1 Protocol adherence over time

The protocol exists since `e685cbc` (2026-04-19). Source commit = any commit touching `src/`. Merge and settings-only commits excluded.

| Period                  | Source commits | `docs/context/` touched in same commit | Rate  | Misses (src lines added)                                         |
| ----------------------- | -------------- | -------------------------------------- | ----- | ---------------------------------------------------------------- |
| 2026-04-26 → 05-02      | 8              | 5                                      | 63 %  | `e1e1a6e` (+8), `3677833` (+12), `2cfd1cb` Node 24 (+5)         |
| 2026-06-29 → 07-19      | 7              | 6                                      | 86 %  | `632c4bc` UI refactor (+159)                                     |
| 2026-08-01 → 08-10      | 5              | 4                                      | 80 %  | `01ce9b1` cardList fix (+89; introduced `mergeFieldColumns.ts`)  |
| 2026-08-24 → 08-30      | 11             | 9                                      | 82 %  | `504a71f` ActionsStep edit (+84), `c9a7664` analytics (+2)       |
| 2026-09-05 → 09-13      | 2              | 2                                      | 100 % | —                                                                |
| **Total since protocol**| **33**         | **26**                                 | **79 %** | 7 commits, **359 of 55,571** src lines (0.6 %)                |

- Same-or-next-commit rate: 31 / 33 (94 %), but "next" includes `2cfd1cb → b428c80`, a 58-day gap — the metric is meaningless past one commit.
- Longest stretch without a doc update: 3 commits (`e1e1a6e`, `3677833`, `2cfd1cb`; 2026-04-29 → 05-02; 25 lines). Since June: never more than 1.
- Trend: flat-to-up. Every miss since July is ≤ 160 lines. Two misses matter anyway: `2cfd1cb` (Node 24) left `foundation/00-overview.md:50` pointing at `node@20` to this day; `01ce9b1` produced findings F-5 and F-18.
- **Documentation-only commits since the protocol: 0.** Every doc edit lives inside a feature commit. 5,532 doc lines added for 55,571 source lines (1 : 10).
- Corpus growth: 95.8 KB at `e685cbc` → 569.5 KB at `946c162` (6×; +39 KB per active week). Modules 260.7 KB, decisions 249.3 KB, foundation 48.9 KB.

Pre-protocol (2026-03-01 → 04-19): 16 source commits, 0 doc updates — not counted; the tree did not exist.

### 2.2 ADR cadence and bar

| Metric                                                      | Value                                                                |
| ----------------------------------------------------------- | -------------------------------------------------------------------- |
| ADRs                                                        | 47 (all `Status: accepted`; 0 superseded)                            |
| Active ISO weeks (≥ 1 commit), total / since protocol       | 15 / 12                                                              |
| ADRs per active week since protocol                         | 3.9                                                                  |
| ADRs per commit day since protocol (26 days)                | 1.8                                                                  |
| Commits carrying ≥ 4 ADRs                                   | 4 (`ae3eb07` 7, `930ddd5` 5, `946c162` 5, `b428c80` 4) = 21 of 47   |
| ADR `Date` earlier than its commit                          | 35 of 47 (median lag 2 days; March ADRs backfilled 30–40 days, June 22–23) |
| ADRs edited after creation                                  | 1 (`2026-07-09`, correction note appended 2026-08-28 — `CLAUDE.md` says supersede, never edit) |
| ADRs that are phases of a multi-ADR arc                     | **32 of 47 (68 %)**: lifecycle 5, photo addressing 5, design system 4, select/field-editor 3, invitation accounting 3, feed 3, storage 2, snapshots 2, URL state 2, presence 2, override 2 |
| ADRs contradicted by their own commit                       | 3 (`07-09` stub "safe no-op" — live branch, found after 44 days; `08-28-write-path` "`updateCardCode` does not snapshot" — `930ddd5:src/lib/dal/cards.ts:591-622` calls `captureCardSnapshot`; `09-05` "Production stays on R2" — commit title says migrated) + 1 superseded by the next commit the same day (`08-25-feed-grouping` → `08-25-feed-limit`) |
| `Decision` sections longer than the template's "1–3 clear sentences" | 21 of 47 (e.g. `04-27` 8 paragraphs, `07-18` 4, `08-02-card-list` 6, `09-05` 9) |

Sample of 8 against the README bar (trade-off / reversal / constraint on future features):

| ADR                                       | Clears today? | Why                                                                                              | Phase of an arc? |
| ----------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------ | ---------------- |
| `2026-03-09-auto-actions-sequential`      | yes           | sequential vs best-effort; constraint #11                                                        | no (paired with 03-15) |
| `2026-04-25-resend-email-provider`        | **no**        | one sentence naming a vendor, version and two env vars — module `Key files` content              | no               |
| `2026-06-07-phase3-inline-style-migration`| half          | items 2–3 (decorative palette, `--role-*`) are constraints; 1, 4–7 are execution notes of 06-06  | yes (3 of 4)     |
| `2026-07-17-card-lifecycle-edit-controls` | **no**        | where buttons live + a `?flash=` param; README excludes cosmetic UI; "no toast library" is the only decision | yes (3 of 5) |
| `2026-08-02-history-url-state-and-return` | yes           | first instance of "list state lives in the URL", now `02-conventions.md` §3                      | yes (1 of 2)     |
| `2026-08-25-feed-limit-counts-groups`     | formally      | a reversal — of a clause written the same day; an edit before shipping, not a decision            | yes              |
| `2026-08-29-inclusive-date-scan-validations` | yes        | comparator semantics changed in place; labels now carry meaning the identifiers do not          | no               |
| `2026-09-08-photo-cache-version-token`    | yes           | 7-day TTL vs freshness trade-off                                                                 | yes (5 of 5)     |

4 clear, 2 borderline, 2 fail; 5 of 8 are phases.

### 2.3 Cost of a session

Fixed per session: `CLAUDE.md` 6,254 B + `INDEX.md` 5,326 B + `foundation/` 48,850 B = **60,430 B ≈ 15.1k tokens**.

Task shapes, from the 33 post-protocol source commits by subject:

| Shape (commits)                            | `INDEX.md` row → files loaded                                   | Bytes   | ≈ tokens | Session total |
| ------------------------------------------ | --------------------------------------------------------------- | ------- | -------- | ------------- |
| A · scan / action / feed (≈ 10)            | "Scan, scanner…" → `scanning` + `actions` + `dashboard`         | 64,893  | 16.2k    | **31.3k**     |
| A' · invitation accounting variant         | `actions` + ADR `2026-08-30`                                    | 34,164  | 8.5k     | 23.6k         |
| B · card / field / validation (≈ 6)        | "Field type…" → `fields` + `validations`                        | 38,435  | 9.6k     | 24.7k         |
| B' · same, "Card CRUD" row                 | `cards` + `fields`                                              | 57,796  | 14.4k    | 29.6k         |
| B'' · same, "CardType wizard" row          | `card-types` + `fields` + `actions` + `validations`             | 74,332  | 18.6k    | 33.7k         |
| C · photo / storage / env (≈ 8)            | **no row matches** "photo", "upload", "storage", "webcam"; nearest "Deploy, env vars" → `infrastructure` | 32,397 | 8.1k | 23.2k |
| C' · what a photo task actually needs      | `infrastructure` + `fields` + `cards`                           | 90,193  | 22.5k    | 37.6k         |

`CLAUDE.md:63` advertises "typical overhead is ~2.5k tokens per task". Measured: **23k–38k**, 9–15× the claim. The modules alone are 3–9× it. The figure was written on 2026-04-19 when the whole tree was 95.8 KB.

### 2.4 Decay rate

Each `DOC-STALE` finding of the Phase 1 audit, dated with `git log -S` on both sides.

| F    | Module      | Doc text written | Code diverged                         | Wrong at birth? | Age at audit | Syncs of the file it survived |
| ---- | ----------- | ---------------- | ------------------------------------- | --------------- | ------------ | ----------------------------- |
| F-4  | fields      | 2026-04-19       | never true (`common-fields.ts` since 04-19, no `tenantId` ever) | yes | 152 d | 9 |
| F-5  | fields      | 2026-04-19       | 2026-08-01 (`mergeFieldColumns.ts`); "dashboard settings" claim never verifiable | mixed | 48–152 d | 9 |
| F-7  | fields      | bullet re-touched 2026-08-30 | 2026-08-25 (`PhotoRenderer` moved) | **no — decayed**, then edited 5 days later without noticing | 24 d | 2 |
| F-8  | fields      | 2026-04-19       | never true (`text` since 03-05)       | yes             | 152 d        | 9 (incl. a 09-13 edit of the adjacent text) |
| F-9  | fields      | 2026-09-13       | same commit                           | yes             | 5 d          | 0 |
| F-10 | fields      | 2026-04-29       | 2026-08-04 (stable route)             | **no — decayed** | 45 d        | 4 |
| F-11 | fields      | 2026-09-13       | same commit                           | yes             | 5 d          | 0 |
| F-12 | validations | 2026-04-19       | never true (since 03-08)              | yes             | 152 d        | 5 |
| F-13 | validations | 2026-04-19       | never true (`validateScan` never in the DAL) | yes      | 152 d        | 5 (bullet re-touched 07-19 and 08-24) |
| F-15 | card-types  | 2026-04-19       | never true (since 03-05)              | yes             | 152 d        | 5 |
| F-16 | cards       | 2026-04-19       | never true (15 operators since 03-10) | yes             | 152 d        | 12 |
| F-17 | cards       | 2026-08-28       | same commit                           | yes             | 21 d         | 1 |
| F-20 | validations | 2026-04-19       | never true (since 03-10)              | yes             | 152 d        | 5 |

- **10 of 13 were false the day they were written**: 7 in the bootstrap extraction (`e685cbc`), 3 in the last two feature syncs (`930ddd5`, `946c162`). Only 2 decayed. This is a write-time accuracy problem, not a decay problem.
- Every at-birth error survived every subsequent sync of its file (5–12 each). A sync edits the sections the feature touched and re-reads nothing else — exactly what `UPDATE-PROTOCOL.md` §2 instructs ("Do not rewrite sections that did not change").
- Rate. Doc-side findings in the batch (13 stale + 1 phantom + 3 absent = 17): 8 from the one-off bootstrap, 9 from 11 subsequent active weeks → **0.8 findings per active week for 4 of 12 modules**. Extrapolated to the tree at the same density (assumption; the other batches are not audited): ≈ 2.5 per active week, ≈ 50 present today.
- Projection at the current cadence (12 active weeks per 22 calendar weeks): six months ≈ 13 active weeks → +10 in this batch, +30 tree-wide, on top of what is there. Halving the write-time error rate matters more than any periodic re-check.

### 2.5 Where the process actually broke

**(a) The S3 migration — `9493a71`, 2026-09-05.** The commit touches `src/lib/storage/*`, `scripts/push-photos-to-bucket.sh`, `.env.example`, `docs/ENVIRONMENTS.md`, the new ADR, `04-constraints.md` #25 and `infrastructure.md`. Every one of those documents says R2 is production. The migration itself — `STORAGE_DRIVER=s3`, `S3_REGION`, credentials on Vercel, `aws s3 sync` — touches **zero repository files**. Trace against the protocol:

| Step | What it did on 09-05 | Why it could not catch it |
| ---- | -------------------- | ------------------------- |
| 1 · scope via `git diff --name-only` | listed storage files → `infrastructure` | file-based by construction; a Vercel env change and a bucket copy have no file |
| 2 · update module | `infrastructure.md` Recent changes: "**Production stays on R2** — this ships the driver, not a migration" (line 270) | written from the same mid-session belief as the ADR; consistency with no source of truth |
| 3 · foundation | #25 rewritten to "`r2` (Cloudflare R2, the production driver today)" | same |
| 4 · ADR | Decision: "**Production stays on R2.** This ADR ships the driver, not a migration." `ENVIRONMENTS.md` gained a future-tense how-to "¿Puedo pasar producción a AWS S3?" | the ADR was finished, then the how-to was executed, and nothing re-opened the ADR |
| 6 · report | format has no line for runtime state | — |
| commit message | "…and migrate production to it" | the only artefact written **after** the migration; the only correct one |

Is same-commit ADR authoring the failure mode? The commit boundary is not the cause — it is the camouflage. The three ADR clauses that turned out false (`07-09` "safe no-op stub", `08-28` "`updateCardCode` does not snapshot", `09-05` "not a migration") share a shape: **negative-scope statements about what the change does not do**, written before the session ended. Splitting the ADR into its own commit would change nothing for one person who writes both. What would have to be true for the protocol to catch a widened scope: (1) an ordering rule — the ADR's `Decision` is re-read against the commit subject *after* the subject is written, which a `commit-msg` hook can force by printing both side by side; (2) runtime facts (production driver, bucket, region, DB host) live in **one** dated place, and a check fails any other document that restates them — then "Production stays on R2" cannot be written into an ADR or a constraint at all, and the migration is a one-line edit instead of five; (3) negative-scope clauses in a new ADR are listed by the same hook as the ones to re-verify.

Cost of the miss: `.env.prod` on the wrong bucket for 11 days (`ENVIRONMENTS.md` working-tree note), `pnpm push:photos` aimed at R2, and thirteen days later `04-constraints.md:51`, `infrastructure.md:270`, ADR `09-05`, ADR `04-27`, committed `ENVIRONMENTS.md:20-21,204,315` still say R2.

**(b) `Open TODOs: None` while ⚠️ items sit in prose.** Step 2 says "add new TODOs introduced; remove TODOs resolved". The executor redefined the section as a grep: five modules literally say "no tagged `TODO:` comments in source as of sync date" (`cards`, `fields`, `validations`, `card-types`, `scanning`). The same syncs wrote the real open items elsewhere: `fields.md:163` under an unsanctioned `## Future considerations` ("`default_value` … never applied"), `cards.md` ("batch endpoint remains the real fix"), ADR `08-02` follow-ups. Step 6's counters "TODOs resolved: n. TODOs added: n" therefore printed 0 / 0 on every one of the 5–12 syncs of those files, and a 0 / 0 that never changes was never questioned. The step that should have caught it is step 2 (the definition was substituted) and step 6 (the counter is a signal only if someone reads it — nobody does, because the report is chat output that git never sees).

Where the section *is* used it is undated and partly false: `infrastructure.md` carries 7 items with no date, one of which (`:257`, "fill `S3_BUCKET` in from the Cloudflare panel") is wrong since 09-05, and one ("migration `0022` not applied to Neon") cannot be checked without querying production; `dashboard.md` and `history.md` carry the same 600-byte item verbatim.

**Further instances of the two shapes.**

ADR contradicted by its own commit (beyond `09-05`):
- `2026-07-09-tenant-action-strategies` (commit `ecf00d0`): "ships as a safe no-op stub" — the stub had a live, unlogged write; found 2026-08-28 and corrected by editing the ADR (`:44-47`), which `CLAUDE.md` forbids.
- `2026-08-28-card-snapshots-write-path` (commit `930ddd5`): "`updateCardCode` does not snapshot" (`:218`) — in the same commit `src/lib/dal/cards.ts:591-622` snapshots inside `updateCardCode`, and `cards.md` in the same commit says "four write paths" at line 48 and "Five write paths" at line 123. Still unmarked.
- `2026-04-27-photo-storage-r2-minio` (commit `04ff356`): "out-of-band janitor … runs weekly" (`:42`) — no janitor was ever committed (`grep -ri janitor` hits only docs). Not the same commit's contradiction, but a decision recorded as operational that never existed.

Structurally present, factually empty or false:
- `INDEX.md:5` — "Card archiving feature: COMPLETE (5/5)": a status banner for a feature finished 2026-07-19, 61 days old, first line every session reads.
- `foundation/00-overview.md:50` — "Node.js v24 ONLY … Use `/opt/homebrew/opt/node@20/bin/node`": the sentence was fixed on 07-19 (`ae3eb07`), the path was not; `CLAUDE.md` even says "Older notes about Node v20 are stale" instead of fixing it.
- `foundation/02-conventions.md:70-71` — `photo → value_text (URL)` false since 04-29 (keys, not URLs; 142 days); `select → single string; multi-select is not implemented` false since 09-13. Header says `Last updated: 2026-06-06`; the file changed 08-04.
- `foundation/03-glossary.md:23` — "`log_type` is `scan` or `action`": false since 07-19 (`lifecycle`, then `card_edit`); `:53` — `getCommonFieldDefinitions(tenantId, …)`: never true.
- Foundation `Last updated` headers wrong in 4 of 5 files (`00` says 06-06, changed 07-19; `02` says 06-06, changed 08-04; `04` says 08-24, changed 08-28, 09-05, 09-13; `03` off by one day). The field is dead even as a sync stamp.
- `01-architecture.md:41` vs `:242` — `card_edit` "excluded from `/history` temporarily" vs "all four log types" (Phase 1 §5.2).

---

## 3. Answers

**1. Is `UPDATE-PROTOCOL.md` executed?** Partially — executed by the letter, dead where the letter is a proxy.

| Step | Status | Evidence |
| ---- | ------ | -------- |
| 1 scope | executed | doc files touched track src files touched (`946c162`: 51 src → 9 modules + 5 ADRs) |
| 2 module sections | executed for `Last updated`, `Last feature`, `Key files`, `Main flows`, `Recent changes` (12/12 at 5 entries) | — |
| 2 · `Open TODOs` | **dead letter** in 5 of 12 modules (grep proxy); undated where used | §2.5 (b) |
| 2 · "keep entries concise" | dead | Recent-changes entries 330–1,520 B; `cards.md` Recent changes alone is 4.1 KB, above the whole-module cap |
| 3 foundation | executed for `01`, `04`; **dead** for `00`, `02`, `03` | `02-conventions` storage table missed multi-select on 09-13 although three ADRs shipped for it; `00` Node path; `03` `log_type` |
| 4 ADR | over-executed | 3.9 per active week; 68 % phases; 21 Decisions exceed the template length |
| 5 ask before new module | unobservable | 2 modules created (`card-designs` 04-27, `presence` 08-25); git cannot show whether the user was asked |
| 6 report | unobservable and unread | chat output; its TODO counters were 0/0 for five months on five modules |
| hygiene · 4 KB split rule | **dead** | 0 splits in history; all 12 modules over the cap (2.5×–8.4×) |

**2. The 4 KB cap.** Change what modules may contain; set the number to 12 KB and enforce it by script. Enforcing 4 KB is impossible: `cards.md`'s `Key files` section alone is 11 KB for 46 files at one line each, and that section is the doc's most accurate part (1 wrong path in ~110). Raising the cap alone changes nothing — the overrun is prose that belongs elsewhere: Recent-changes entries that restate the ADR they cite (5 × ~1 KB per module), rationale paragraphs duplicated three ways (Phase 1 §5.2: snapshots in `01-architecture` §9c + `cards.md` + two ADRs, 25 KB), and two near-verbatim copies of "photo display". With entries capped at 3 lines and rationale confined to ADRs, `cards` splits into three ~10 KB files along the seams Phase 1 named (cards / card-snapshots / lifecycle) and `fields` into two (fields / photos). The cap is then a real ceiling, checked in a hook, not a wish.

**3. `Last verified`.** Add one field to the module header, hand-stamped only by a verification pass, never by a sync:

```
**Last updated**: 2026-09-08 · **Last verified**: 2026-09-18 @ cc8e85a · **Last feature**: …
```

Semantics: "every `Key files` path and every claim in this file was checked against the tree at `<sha>`". A sync updates `Last updated` and **must leave `Last verified` alone**; otherwise the two fields collapse into one, which is the current state. How a future session uses it, mechanically:

1. Run `pnpm docs:check --since` (the script in Rec. 2). For each module it parses the sha and every path in `Key files`, runs `git log --oneline <sha>..HEAD -- <paths>`, and prints `module: N key files changed since <date>` plus the list.
2. `N = 0` → trust the module; skip verification. This is the common case after a 3-week gap with no commits.
3. `N > 0` → the listed files are the **only** ones to open before relying on the module; check the sections that name them, then re-stamp.
4. No `Last verified` field → the module is unverified; treat every claim as a lead, not a fact (today's state for all 12).

Why this is the highest-value change: it converts verification from a ritual ("audit every batch every N weeks", which this maintainer will not sustain) into a demand-driven check that costs one command and is exact about what to re-read. It would have caught F-7 and F-10 the first time a session needed `fields.md` after 08-04. It does **not** catch at-birth errors — Rec. 2 does that.

**4. `Open TODOs`.** Delete the section from modules and move open items to one dated list, `docs/context/OPEN.md`, one line per item: `- [ ] 2026-09-05 · infrastructure · S3_BUCKET blank in .env.prod → …`. Evidence: where the section is "real" it is undated (7 items in `infrastructure.md`, none datable), duplicated (`dashboard`/`history`), and already false in one case; where it is "None" the real items are in `## Future considerations` and ⚠️ prose. A returning maintainer needs one list to scan, not twelve sections of which five lie. ⚠️ stays reserved for invariants ("this is deliberate, do not simplify"), which is what 9 of the 11 markers in `cards.md` already are. Step 6's counters become a `git diff` of that one file, which is the first time they would be checkable.

**5. `INDEX.md` routing contract.** Rows route to modules only; ADRs are reached through a module's citation, never from the index. 16 of 34 rows route to a `decisions/` file today; Phase 1 §4.3 showed every in-batch row already has a module holding the content, and the ADR adds rationale, not specification. The two design-system rows route to `foundation/02-conventions.md` §"UI primitives + tokens" / §"Color usage", which restate every rule and are read every session anyway — delete the rows. Add the two rows the git log shows are missing: photo / upload / storage / webcam (≈ 8 of 33 commits, no row) and tenant-scoping / ownership check (F-1). Delete the banner at line 5. Enforce "no row contains `decisions/`" in the script.

**6. ADR bar.** Both problems are real, and the fix is one rule: **one ADR per arc, append-only.** Volume: 32 of 47 are phases; 21 Decisions are pages long; the ADR corpus (249 KB) equals the module corpus (261 KB) and is restated inside it. Retrieval: the index routes to point-in-time files and modules copy their text, so a reader meets the same claim three times and cannot tell which one is current (F-3: five copies of "R2 in production"). Going forward: a new phase of an existing arc is a dated `## Phase n — <title>` appended to the arc's file with its own Decision and Alternatives, never a new file and never an edit of earlier text (this needs a one-line amendment to `CLAUDE.md`'s "never edit ADRs"). Bar additions from the sample: no ADR for control placement, provider/vendor picks or a phase that "applies the same mechanism" — those are `Recent changes` lines. `Decision` ≤ 3 sentences as the template already says, checked by the script as ≤ 600 B. Do not merge the existing 47 in a hurry; Phase 1 §4.2 has the grouping with every alternative counted — that is a one-off Phase 2 task.

**7. The absence test.** Reading order per `CLAUDE.md` and `README.md`: `CLAUDE.md` → `INDEX.md` → `foundation/00…04` → routed modules → cited ADRs. Where the returning person is misled, blocked or pushed into source, in that order:

1. `CLAUDE.md:63` — "~2.5k tokens per task": a 10× misdirection. `CLAUDE.md` names `docs/ENVIRONMENTS.md` as the reference for environments; the committed file (`:20-21`, `:204`, `:315`) says production photos are on R2. First infrastructure task → wrong bucket. This is the 09-05 → 09-16 incident replayed.
2. `INDEX.md:5` — banner about a feature finished two months ago. Rows 14, 20–25, 27, 30–31, 33–35, 39, 41–42 route to ADRs → the reader treats a point-in-time record as the spec. No row for photos/storage/upload; the fallback rule ("ask before coding") blocks an agent session on a domain with 8 commits of history.
3. `foundation/00-overview.md:50` — on a fresh machine the reader installs `node@20` as instructed and violates the first non-negotiable in `CLAUDE.md`. Blocked until they find `engines.node`.
4. `foundation/02-conventions.md:70-71` — a select or photo task starts from a false storage model.
5. `foundation/03-glossary.md:23,53` — two log types instead of four; a `tenantId` parameter that does not exist.
6. `foundation/04-constraints.md:51` — third repetition of R2.
7. Modules — `Last updated: 2026-09-08` on 8 of 12 reads as fresh. `fields.md` sends them to `src/components/cards/renderers/PhotoRenderer.tsx` (gone since 08-25) and to `dal/field-definitions.ts` for a function that lives in `common-fields.ts`; `validations.md` sends them to the DAL for `validateScan`. Three dead ends → into the source. `Open TODOs: None` in five modules → they believe nothing is pending in cards, fields, validations, card types or scanning.
8. `infrastructure.md:251-260` — seven undated TODOs; `:257` sends them to the Cloudflare panel for an S3 bucket; whether `0022` is applied to Neon can only be answered by opening production.
9. ADRs read newest-first: `09-05` "Production stays on R2" (`:73`), `04-27` "R2 in production", "signed GETs embedded in the page payload", "janitor runs weekly" — three reversed or never-built clauses under `Status: accepted`; `08-28-write-path:218` false since its own commit.

A second developer with no memory of the migration would run `pnpm push:photos` against R2 within the first hour of infrastructure work; that is the concrete harm, and it is documented in five places.

**8. The single change that would have prevented the most Phase 1 findings** is a rule of evidence at write time: no `Key files` bullet, symbol, signature, count or path may be written into a module unless the writer opened the file in that session — the same rule Phase 1 applied when reading. It addresses the 10 at-birth `DOC-STALE`, the phantom (F-6), and the three at-birth ADR contradictions; 11+ of 21. Its script-enforceable core (paths exist; every backticked identifier in a `Key files` bullet occurs in the file the bullet names; ADR Decision negative-scope clauses listed for re-read) would have blocked F-4, F-6, F-7, F-12, F-13 outright. Cost per commit: the enforceable part is ~2 s in a `pre-push` hook; the judgment part is 5–15 minutes of agent time on a sync the size of `946c162` (9 modules) — which is what the sync should have cost all along, because every one of those 9 modules was touched anyway.

---

## 4. Recommendations (ranked)

| # | Change | Cost | Buys | Script-enforceable | Incremental |
| - | ------ | ---- | ---- | ------------------ | ----------- |
| 1 | **`Last verified @ <sha>` field** in every module header; stamped only by a verification pass; `pnpm docs:check --since` lists Key files changed since the sha (Answer 3). | one-off 1 h (script + stamp the 4 audited modules once Phase 2 fixes land); per session 1 command; per commit 0 | verification on demand, exact about what to re-read; skip when nothing changed; no ritual | yes (the list; the stamp is human) | yes — unstamped = unverified |
| 2 | **`scripts/docs-check.sh`** in `pre-push` / CI: Key-files paths exist; backticked identifiers in Key-files bullets occur in the named file; module ≤ 12 KB; no `decisions/` target in `INDEX.md`; no `- [ ]` or `## Open TODOs` in modules; `OPEN.md` lines start with a date; runtime-fact phrases (`production driver`, `stays on`, `in production`) appear only in `docs/ENVIRONMENTS.md`; ADR `Decision` ≤ 600 B and its "does not / stays / not a" clauses printed on commit. | one-off 2–3 h; per commit ~2 s | blocks F-4/F-6/F-7/F-12/F-13-class errors at push time; makes Recs 1, 3, 5, 6, 7 checkable | by definition | yes — one check at a time, warn before fail |
| 3 | **Single-source runtime facts.** Production driver, bucket, region, DB host, cron secret presence live only in the `ENVIRONMENTS.md` table with a `verificado: <date>` column; `04-constraints` #25, `infrastructure.md`, ADRs cite "see `ENVIRONMENTS.md`" and never restate the value. | one-off 30 min; per commit 0 | the 09-05 incident becomes one edit in one file; a restatement fails Rec. 2 | yes | yes |
| 4 | **ADR: arc files, append-only phases, Decision ≤ 3 sentences, written last.** New phase = dated section in the arc's file; ADR finalised after the commit subject and compared to it; bar excludes control placement, vendor picks, "same mechanism" phases. Amend `CLAUDE.md` "never edit ADRs" → "never edit an earlier phase". Do not merge the existing 47 now. | per ADR ~2 min; one-off 15 min (README/TEMPLATE/CLAUDE.md text) | files stop multiplying (47 → ~26 equivalent); the same-commit contradiction gets a forced re-read | partially (hook prints Decision vs subject; judgment is human) | yes |
| 5 | **`INDEX.md` contract**: rows route to modules only; rewrite the 16 ADR-routed rows to their owners (Phase 1 §4.3); delete the two design-system rows (already in `02-conventions`) and the line-5 banner; add photo/storage/upload and tenant-scoping rows. | one-off 30 min; per commit 0 | no point-in-time record read as spec; two undocumented domains routable | yes (`decisions/` grep) | yes |
| 6 | **Module content rules + 12 KB cap**: Recent-changes entries ≤ 3 lines and cite the ADR instead of restating; rationale lives in ADRs; split `cards` (cards / card-snapshots / lifecycle) and `fields` (fields / photos) on next touch. | per commit −5 min (less to write); one-off split 2–3 h in Phase 2 | shape-B session cost 14.4k → ~8k tokens; one owner per domain (photos, lifecycle have none today) | cap: yes; content: instruction | yes — split on next touch |
| 7 | **`Open TODOs` → `docs/context/OPEN.md`**, dated, one line per item; delete the section from modules; ⚠️ reserved for invariants. | one-off 30 min; per commit ~0 | one list for the returning maintainer; step-6 counters become a real diff | yes | yes |
| 8 | **Derive `Last updated` from git** (`git log -1 --format=%ad -- <file>`, printed by the script) and drop the hand-maintained header value in `foundation/` and modules; keep only `Last verified` and `Last feature` by hand. Replace `CLAUDE.md:63`'s "~2.5k" with the measured 23k–38k range or delete the sentence. | one-off 15 min; per commit 0 | removes a field that is wrong in 4 of 5 foundation files; stops a 10× misdirection | yes | yes |

Ritual warning: a scheduled "verify batch N every M weeks" is not on this list on purpose — it needs steady discipline and would be dropped at the first three-week gap. Rec. 1 replaces it.

---

## 5. Keep as-is

- **Docs in the feature commit.** 79 % of source commits, 99.4 % of source lines; every miss since July is ≤ 160 lines. The habit exists; do not add a separate doc commit.
- **`Key files` as the spine of a module.** ~110 paths in the batch, 1 missing. The section is the most reliable thing in the tree and the anchor Rec. 1 and 2 hang off. Keep one line per file.
- **`Recent changes` capped at 5.** Honoured 12 / 12. Only the entry length needs a rule.
- **`01-architecture.md` and `04-constraints.md` are touched when they should be** (3 edits in 3 weeks; migration `0022`, `is_system`, storage driver all recorded). The foundation trigger works for those two files.
- **ADR alternatives are preserved in full.** Phase 1 counted 20 alternatives across the five lifecycle ADRs alone. The rationale record is rich; Rec. 4 changes packaging, not content.
- **ADR immutability is honoured** 46 / 47. Keep the rule; Rec. 4 only adds append-only phases.
- **`docs/ENVIRONMENTS.md` as the named reference** for which command hits which environment (`CLAUDE.md`, constraint #28). The mechanism is right; only the storage value is wrong and duplicated. Rec. 3 makes it the sole holder.
- **The scan / lifecycle / snapshot behavioural claims are accurate.** Phase 1 found 0 behavioural drift in `cards` Main flows (63 claims) and `validations` engine semantics (26). The prose about what the system does is trustworthy; the errors are in file locations, signatures and counts — precisely what a script can check.

---

## 6. Proposed `UPDATE-PROTOCOL.md` (full text — proposal only, not applied)

```markdown
# Update Protocol

Executed when the user says **"update context"** (or equivalent) at the end of a feature or fix, and by the `pre-push` hook (`pnpm docs:check`) on every push.

## Goals

1. Module documents are true at the moment they are written, and say when they were last checked.
2. Non-trivial decisions are recorded once, in one ADR per arc.
3. `foundation/` changes only when a fundamental changes.
4. Runtime facts (what production runs on) live in exactly one place.

## Rule of evidence

A path, symbol, signature, count or behaviour is written into a document only if the writer opened the source file in this session. Nothing is written from memory, from a summary, or from another document. If a claim cannot be checked now, it is not written.

## Execution steps

### 1. Identify scope

1. `git diff --name-only <last-commit-before-session>..HEAD`, or the session's file list.
2. Read the commit subject(s) of the session. If a subject names a deploy, migration, environment or production change, add `docs/ENVIRONMENTS.md` to the scope even though no file under `src/` says so.
3. Map touched files → modules via each module's `Key files`. `src/lib/db/schema/` → `infrastructure` + every module using the modified tables.

Produce the explicit list of modules and of runtime facts that changed. Do not proceed until both are explicit.

### 2. Update each affected module

Header: `**Last verified**: <date> @ <sha> · **Last feature**: <one line>`. A sync **never** changes `Last verified`; only a verification pass (step 7) does. `Last updated` is not hand-maintained — `pnpm docs:check` prints it from git.

Sections, updated only where content changed:

- `Key files` — add / remove; one line per file; every backticked identifier in a bullet must occur in that file (`docs:check` verifies).
- `Data model` — only if the schema changed; columns and non-obvious invariants only. The schema itself is `src/lib/db/schema/`.
- `Main flows` — only if a flow's behaviour changed or a flow was added. State the rule and cite the ADR; do not restate the ADR's reasoning.
- `Extension points`, `Module interactions` — only if the surface changed.
- `Recent changes` — prepend one dated entry of **at most 3 lines**: what changed, which files, which ADR. Max 5 entries; prune the oldest.

No `Open TODOs` section in a module. Open items go to `docs/context/OPEN.md` (step 5). ⚠️ marks a deliberate invariant, never an open item.

Do not rewrite sections that did not change.

### 3. Foundation (rare)

Touch `foundation/` only if:

- a non-negotiable constraint changed → `04-constraints.md`;
- a project-wide code pattern was adopted or a field-type / storage rule changed → `02-conventions.md` (check its tables);
- a domain term or enum value was added → `03-glossary.md`;
- a table was added or an architectural pattern changed → `01-architecture.md`;
- a stack component or runtime requirement changed → `00-overview.md`.

A runtime fact (production storage driver, bucket, region, DB host, cron secret presence) is never written into `foundation/`, a module or an ADR. It is edited in the table in `docs/ENVIRONMENTS.md`, with its `verificado` date, and cited from elsewhere by name. `docs:check` fails a restatement.

### 4. ADR — one per arc, append-only, written last

Create or extend an ADR when the change involves a deliberate trade-off between reasonable options, a reversal of a previous decision (cite it and mark it `superseded`), or a constraint that future features must respect.

Not an ADR: bug fixes, refactors without behaviour change, cosmetic or placement UI changes, dependency or vendor/config picks, and a phase that applies an earlier ADR's mechanism to another surface — those are `Recent changes` lines.

- A new phase of an existing arc is appended to that arc's file as `## Phase n — <title> (<date>)` with its own Context, Decision, Consequences and Alternatives. Earlier phases are never edited.
- `Decision` is 1–3 sentences (≤ 600 bytes). Reasoning goes in Context and Consequences.
- The ADR is finalised **after** the commit subject is written. Re-read `Decision` against the subject; every clause of the form "does not …", "stays …", "not a …" is checked against the tree before commit. `docs:check` prints these clauses for any ADR added or extended in the commit.
- File naming for a new arc: `decisions/YYYY-MM-DD-short-kebab-title.md`. Template: `decisions/TEMPLATE.md`.

### 5. Open items

`docs/context/OPEN.md`, one line per item: `- [ ] YYYY-MM-DD · <module> · <what and where>`. Add items this feature introduced; tick and move to the `Done` list at the bottom the items it resolved. No item without a date.

### 6. Never create a new module without asking

If the feature introduces a genuinely new domain, stop and ask, with a proposed name and responsibility statement. Splitting an existing module along a seam already named in a review does not need asking.

### 7. Verification pass (separate from a sync)

Run only when `pnpm docs:check --since` reports changed Key files for a module the current task needs, or when a review asks for it. Open every listed file, correct the module, then set `Last verified: <today> @ <HEAD sha>`. A pass that finds nothing wrong still re-stamps.

### 8. Check and report

Run `pnpm docs:check`. It fails on: a `Key files` path that does not exist; an identifier in a `Key files` bullet absent from its file; a module over 12 KB; an `INDEX.md` row routing to `decisions/`; `- [ ]` or `## Open TODOs` inside a module; an `OPEN.md` line without a date; a runtime fact restated outside `ENVIRONMENTS.md`; an ADR `Decision` over 600 bytes. Fix, re-run, then reply with exactly:

```
Context updated:
- modules/<file>.md — <one-line reason>
- decisions/<file>.md — <phase n | new> — <one-line reason>   (if any)
- foundation/<file>.md — <one-line reason>                    (if any)
- ENVIRONMENTS.md — <fact> → <value>                          (if any)

OPEN.md: +<added> / −<resolved>.   docs:check: pass.
```

## Size and duplication

- Module ≤ 12 KB. Past it, split along a directory or ownership seam and route both halves in `INDEX.md` — never trim by deleting `Key files`.
- A rule is stated once: module states it and cites the ADR; the ADR holds the reasoning; `foundation/` holds only what is project-wide.
- `INDEX.md` routes to modules only. Nothing routes to an ADR.
```
