# Update Protocol

Executed when the user says **"update context"** (or equivalent) at the end of a feature or fix.

## Goals

1. Module documents are true when written, and say when they were last checked.
2. Non-trivial decisions are recorded once, in one ADR per arc.
3. `foundation/` changes only when a fundamental changes.
4. Runtime facts (what production runs on) live in exactly one place: `docs/ENVIRONMENTS.md`.

## Rule of evidence

A path, symbol, signature, count or behaviour is written into a document only if the writer opened the source file in this session. Nothing is written from memory, from a summary, or from another document. If a claim cannot be checked now, it is not written.

## Execution steps

### 1. Identify scope

1. `git diff --name-only <last-commit-before-session>..HEAD`, or the session's file list.
2. Read the commit subject(s) of the session. If a subject names a deploy, migration, environment or production change, add `docs/ENVIRONMENTS.md` to the scope even though no file under `src/` says so.
3. Map touched files → modules via each module's `Key files`. `src/lib/db/schema/` → `infrastructure` + every module using the modified tables.

Produce the explicit list of modules and of runtime facts that changed. Do not proceed until both are explicit.

### 2. Update each affected module

Header: `**Last verified**: <date> @ <sha> · **Last feature**: <one line>` (`Last verified` only where a verification pass set it). A sync updates `Last feature` and **never** changes `Last verified`; only a verification pass (step 7) does. There is no hand-maintained `Last updated`: `pnpm docs:check --since` prints each file's last commit date.

Sections, updated only where content changed:

- `Key files` — add / remove; one line per file; every backticked identifier in a bullet must occur in that file (`docs:check` warns otherwise).
- `Data model` — only if the schema changed; columns and non-obvious invariants only. The schema itself is `src/lib/db/schema/`.
- `Main flows` — only if a flow's behaviour changed or a flow was added. State the rule and cite the ADR; do not restate the ADR's reasoning.
- `Extension points`, `Module interactions` — only if the surface changed.
- `Recent changes` — prepend one dated entry of **at most 3 lines**: what changed, which files, which ADR. Max 5 entries; prune the oldest.

No `Open TODOs` or `Future considerations` section in a module. Open items go to `docs/context/OPEN.md` (step 5). ⚠️ marks a deliberate invariant, never an open item.

Do not rewrite sections that did not change.

### 3. Foundation (rare)

Touch `foundation/` only if:

- a non-negotiable constraint changed → `04-constraints.md`;
- a project-wide code pattern was adopted or a field-type / storage rule changed → `02-conventions.md` (check its tables);
- a domain term or enum value was added → `03-glossary.md`;
- a table was added or an architectural pattern changed → `01-architecture.md` (its table maps each table to its module);
- a stack component or runtime requirement changed → `00-overview.md`.

A foundation file re-checked against the tree gets `**Last verified**: <date> @ <sha>`.

A runtime fact (production storage driver, bucket, region, DB host, cron secret presence) is never written into `foundation/`, a module or an ADR. It is edited in «Hechos de producción» in `docs/ENVIRONMENTS.md`, with its `Verificado` date, and cited from elsewhere by name. `docs:check` warns on a restated value.

### 4. ADR — one per arc, append-only, written last

Create or extend an ADR when the change involves a deliberate trade-off between reasonable options, a reversal of a previous decision (cite it and add the supersession to its `Status` line), or a constraint that future features must respect.

Not an ADR: bug fixes, refactors without behaviour change, cosmetic or placement UI changes, dependency or vendor picks, and a phase that applies an earlier ADR's mechanism to another surface — those are `Recent changes` lines.

- A new phase of an existing arc is appended to that arc's file as `## Phase n — <title> (<date>)` with its own Context, Decision, Consequences and Alternatives. Earlier phases are never edited.
- `Decision` is 1–3 sentences, at most 1024 bytes. Reasoning goes in Context and Consequences. `docs:check` fails a longer `Decision` in any ADR dated 2026-09-19 or later.
- The ADR is finalised **after** the commit subject is written. Re-read `Decision` against the subject; every clause of the form "does not …", "stays …", "not a …" is checked against the tree before commit. `pnpm docs:check --base <upstream>` prints these clauses for ADRs changed since the upstream.
- File naming for a new arc: `decisions/YYYY-MM-DD-short-kebab-title.md`. Template: `decisions/TEMPLATE.md`.

### 5. Open items

`docs/context/OPEN.md`, one line per item: `- [ ] YYYY-MM-DD · <module> · <what and where>`. Add items this feature introduced; tick (`- [x]`), add the commit sha and move to `## Done` the items it resolved. No item without a date.

### 6. Never create a new module without asking

If the feature introduces a genuinely new domain, stop and ask, with a proposed name and responsibility statement. Splitting an existing module along a seam already named in a review does not need asking.

### 7. Verification pass (separate from a sync)

Run only when `pnpm docs:check --since` reports changed files for a module the current task needs, or when a review asks for it. Open every listed file, correct the module, then set `**Last verified**: <today> @ <HEAD sha>`. A pass that finds nothing wrong still re-stamps.

### 8. Check and report

Run `pnpm docs:check`. It **fails** on: a `Key files` path that does not exist; an `INDEX.md` row whose target does not exist, or any `decisions/` target in `INDEX.md`; a module over 14288 bytes (or over its entry in `scripts/docs-check.baseline`), or `foundation/` over its baseline; an `Open TODOs` / `Future considerations` section or a `- [ ]` line inside a module; an `OPEN.md` line without a date; an ADR `Decision` over 1024 bytes. It **warns** on: a `Key files` identifier absent from its file, a restated runtime value, a missing path in prose, a hand-maintained `Last updated`. Fix every FAIL, re-run, then reply with exactly:

```
Context updated:
- modules/<file>.md — <one-line reason>
- decisions/<file>.md — <phase n | new> — <one-line reason>   (if any)
- foundation/<file>.md — <one-line reason>                                (if any)
- ENVIRONMENTS.md — <fact> → <value>                                      (if any)

OPEN.md: +<added> / −<resolved>.   docs:check: pass.
```

## Size and duplication

- Module ≤ 14288 bytes (~14 KB). Past it, split along a directory or ownership seam and route both halves in `INDEX.md` — never trim by deleting `Key files`. A module already over the cap may not grow past its entry in `scripts/docs-check.baseline`; raising an entry is a deliberate edit, justified in the commit message.
- A rule is stated once: the module states it and cites the ADR; the ADR holds the reasoning; `foundation/` holds only what is project-wide.
- `INDEX.md` routes to modules only. Nothing routes to an ADR.
