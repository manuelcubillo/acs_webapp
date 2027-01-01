# Project guide for Claude Code

This file is read at the start of every session. Keep it short; the real knowledge lives in `docs/context/`.

## How to work on this project

### At the start of every task

1. Read `docs/context/INDEX.md` — it maps task keywords to the modules you need to load.
2. Read `docs/context/foundation/` once per session (files 00 → 04). Skip if already loaded in this session.
3. Read only the modules from `docs/context/modules/` that the INDEX identified for this task.
4. Run `pnpm docs:check --since`. Before relying on a module, open the files it lists as changed since that module's `Last verified`; a module without `Last verified` is unverified, so treat its claims as leads, not facts.
5. Consult `docs/context/decisions/` only if a module's `Recent changes` section references an ADR relevant to the task.

If the task doesn't match any row in the INDEX routing table, ask before coding — don't guess.

### When I say "update context" (or equivalent)

Follow `docs/context/UPDATE-PROTOCOL.md` strictly. The protocol is deterministic — do not improvise structure, dates, or reporting format.

## Non-negotiable rules (full list in `docs/context/foundation/04-constraints.md`)

- **Node v24.** `engines.node: ">=24"`. Older notes about Node v20 are stale.
- **Every command targets local by default.** `pnpm dev` / `test` / `db:migrate` hit the Dockerized Postgres. Production is reached only via a `:prod` / `:branch` script, which injects `ALLOW_NEON_DB=1` — never put that flag in an env file. One set of secrets per environment; `RESEND_APIKEY` only on Vercel. **`docs/ENVIRONMENTS.md` is the reference** for which command connects where.
- `tenant_id` is always derived from the authenticated session: the role guards (`requireOperator()` / `requireAdmin()` / `requireMaster()`) read `session.user.tenantId` and re-verify membership. The claim itself is server-only (`input: false` on the Better Auth field; server code writes `user.tenant_id` directly). Never from client input, URL, or body — except the external API (`/api/holders/...`), which has a documented `TODO: API_AUTH` and is refused outright when `NODE_ENV=production` (`getTenantFromHeader` throws) until per-tenant API keys exist.
- The registered entity is a **holder** («titular» in the UI); "card" / «carnet» means only the physical object. In raw SQL, `action_logs`, `field_values`, `field_definitions`, `action_definitions` and `scan_validations` still use `card_id` / `card_type_id` / `card_snapshot_id`. ADR `2027-01-01-card-to-holder-rename.md`.
- What opens at the door is a **credential**, never `holders.code`: operational scans resolve through `getHolderByCredential`. A blocked credential is logged and denied, with no override. ADR `2027-01-01-credentials.md`.
- Holder UUIDs are never exposed to the client. The public Holder identifier is `code`, unique per `(tenant_id, code)`.
- Soft delete everywhere. Never hard-delete `field_definitions`, `holder_types`, `action_definitions`, `scan_validations`, or `holders`.
- `field_type` on a field with existing values cannot change. UI blocks; DAL refuses.
- Scan validations inform: they never make a scan fail and never make an action fail server-side. An error-level failure halts the auto-action sequence and, with `allow_override_on_error`, pauses it for confirmation (constraint #9).
- Auto-actions execute sequentially and stop on first failure. If tenant `allow_override_on_error = true`, the confirmation modal flow applies.
- All code comments and JSDoc in English.
- No authorisation in middleware. `src/proxy.ts` (Next 16's renamed middleware file) only redirects cookie-less `/dashboard/:path*` requests to `/login`; authorisation is page-level via `requireOperator()` / `requireAdmin()` / `requireMaster()` guards. ADR `2026-09-22-proxy-cookie-redirect.md`.
- Operational scans and informational consultations are distinct entry paths. Never blur them. See `docs/context/decisions/2026-03-20-operational-vs-informational.md`.
- **All text displayed on pages must be in constants, not inline strings.** ❌ `<p>Delete account</p>` → ✅ `<p>{TEXT.DELETE_ACCOUNT}</p>`. This enables i18n and consistency.
- **UI primitives come from shadcn/ui in `src/components/ui/`** — never hand-roll a primitive that exists there. Add new ones via `pnpm dlx shadcn@latest add <name>`. See ADR `2026-06-06-adopt-shadcn-ui.md`.
- **Color = semantic token only.** Tailwind utilities like `bg-primary`, `text-muted-foreground`, `border-state-warning-border` or CSS vars like `var(--state-denied-icon)`. NEVER hex, NEVER `oklch()` literals, NEVER Layer 1 primitives (`--indigo-600`) in components. See ADR `2026-06-06-design-system-tokens.md`.
- **Reserved state semantics**: `--state-granted` (green) / `--state-denied` (red) / `--state-warning` (amber) / `--state-override` (orange, distinct from amber) / `--state-info` (slate). RESERVED for scan/action/validation outcomes — NEVER decorative. Brand accent is blue-violet only.
- **Every state uses color + icon + label** — color alone is insufficient.
- **Inline `style={{...}}` is deprecated** for color and layout. Use Tailwind utilities + `cn()` from `@/lib/utils`. Files touched after 2026-06-06 must not introduce new inline-style color or layout.
- **Legacy `--color-*` aliases were removed on 2026-06-07.** The `--color-*` names left in `@theme inline` only register Tailwind utilities; reference Layer 2 names (`--primary`, `--foreground`, `--border`, …) or their utilities.

## Code conventions (full list in `docs/context/foundation/02-conventions.md`)

- `@/` alias maps to `src/`.
- Server / client boundary: `page.tsx` (async server component, auth + data fetch) + `<Name>Client.tsx` (client component, UI state).
- All Server Actions wrapped by `actionHandler<T>` (`src/lib/api/response.ts`).
- DAL functions accept `tenantId` explicitly and throw typed errors from `src/lib/dal/errors.ts`.
- Field values use type-specific columns via `mapValueToColumn` / `extractValue` — never access typed columns directly.
- Shared components (used by 2+ domains) go in `src/components/shared/`. Shadcn primitives go in `src/components/ui/`. Theme provider + brand context live in `src/components/providers/`.
- All dashboard pages: `export const dynamic = "force-dynamic"`.
- Zod validates at the Server Action boundary. Same validation engine runs on backend as source of truth.
- Compose className strings with `cn()` from `@/lib/utils`. Use `cva` for variant typing on new component primitives.

## Stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript · Tailwind CSS 4 (CSS-first config) · shadcn/ui primitives (Radix-backed, in `src/components/ui/`) · `next-themes` (mode) + custom brand context (`data-brand`) · `class-variance-authority` + `clsx` + `tailwind-merge` via `cn()` · Better Auth · Drizzle ORM · PostgreSQL on Neon (HTTP driver, no interactive transactions) · pnpm · Vercel · Vitest.

Three-layer OKLCH design tokens — see `docs/context/decisions/2026-06-06-design-system-tokens.md`. Live reference at `/styleguide` in dev (404 in production).

Full detail in `docs/context/foundation/00-overview.md`.

## Do not

- Skip reading the context docs "to save tokens". Read only the modules the INDEX routes to.
- Modify `docs/context/foundation/` unless a fundamental change occurred (constraint changed, new convention adopted, stack component replaced, new table added).
- Create a new module file in `docs/context/modules/` without asking first.
- Edit an ADR's earlier text in `docs/context/decisions/`. Supersede it with a new dated ADR, or append a dated `## Phase n` section to its arc; of an earlier ADR only the `Status` line changes.
- Give `src/proxy.ts` an authorisation role, or introduce a new auth flow, without a preceding ADR.
- Add shadcn/ui or another component library without a preceding ADR.
