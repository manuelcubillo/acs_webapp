# 04 · Non-negotiable Constraints

**Last verified**: 2026-09-22 @ dbc2269

Changing any rule here requires an ADR in `decisions/` that explicitly supersedes it.

## Security and tenancy

1. `tenant_id` is always derived from the authenticated session: the role guards in `src/lib/api/auth.ts` (`requireOperator` / `requireAdmin` / `requireMaster`) read `session.user.tenantId` and re-verify the `tenant_members` row on every call. Never accepted from client input, URL params or request body. The claim itself is server-only: `input: false` in `src/lib/auth.ts`.
2. The only exception is the external API (`/api/holders/...`), which reads the `x-tenant-id` header via `getTenantFromHeader`. Temporary; marked `TODO: API_AUTH`. Disabled in production (`NODE_ENV=production`) until then.
3. Holder UUIDs are never exposed to the client. The public Holder identifier is `code`, unique per `(tenant_id, code)`.
4. Every Server Action reaches a role guard (`requireOperator`, `requireAdmin`, `requireMaster`) before touching data; parsing input first is allowed (the upload actions do). `checkOwnMembershipStatusAction` has no role guard by design: it reports only whether the caller's own membership is still active. ADR-covered exceptions: `createTenantWithMasterAction` (onboarding; `requireAuth`, the user has no tenant yet; ADR `2026-04-25-tenant-bootstrap-best-effort.md`), `acceptInvitationAction` (the token is the authentication; ADR `2026-04-26-member-invitations.md`), `submitDepartureFeedbackAction` (unauthenticated goodbye page; ADR `2026-04-26-account-deletion-feedback-token.md`).
5. At least one active `master` per tenant at all times; `src/lib/dal/members.ts` refuses to demote or deactivate the last one.

## Data integrity

6. Soft delete everywhere. Hard deletes of `field_definitions`, `holder_types`, `action_definitions`, `scan_validations` and `holders` are forbidden, with two exceptions: the retention purge job (`src/lib/server/lifecycle/purge.ts`) and the account-deletion cascade when a tenant's last master deletes their account (`deleteTenant`; ADR `2026-04-26-account-deletion-feedback-token.md`).
   - `field_definitions`, `action_definitions`, `scan_validations` use `is_active = false`.
   - `holders` and `holder_types` use `status` (`lifecycle_status`): `inactive` = off forever, `archived` = trash pending purge. Transitions only through `src/lib/server/lifecycle/`. ADR `2026-07-17-card-lifecycle-archiving.md`.
   - ⚠️ Enforced by the DAL alone since migration 0017: the FKs onto `field_definitions` / `action_definitions` are `CASCADE`, so a stray hard delete silently destroys `field_values`.
7. `field_type` cannot change once any `FieldValue` exists for the definition. UI blocks; the DAL throws `ForbiddenOperationError`.
8. Validation runs on frontend and backend with the same engine (`validateHolder`); the backend is the source of truth.

## Scan and action semantics

9. Scan validations inform. They never make the scan fail (it is always logged) and never make an action fail server-side. An error-level failure halts the auto-action sequence and, with override enabled, pauses it for confirmation; that is the override flow, not a block (ADRs `2026-03-09-auto-actions-sequential.md`, `2026-03-15-allow-override-on-error.md`).
10. Operational scans are always logged and always run auto-actions. Informational consultations are never logged and never run auto-actions. The paths stay distinct (ADR `2026-03-20-operational-vs-informational.md`).
11. Auto-actions execute sequentially and stop on first failure. No parallelism, no best effort.
12. With `dashboard_settings.allow_override_on_error = true`, a failed auto-action surfaces the override modal. The decision is captured in `action_logs.metadata` (`operator_override`, `override_validation_errors`).
13. `executeAction` is read current value → compute → write → log with before/after. Neon HTTP has no interactive transactions, so atomicity is best-effort; the risk is documented in `modules/actions.md`.

## UI and UX

14. Responsive-first. Operators use tablets and phones; test mobile widths before desktop.
15. All text displayed on pages lives in constants or message objects, never inline in JSX. ❌ `<p>Delete account</p>` → ✅ `<p>{TEXT.DELETE_ACCOUNT}</p>`.
16. shadcn/ui is the primitive layer: every interactive component imports from `@/components/ui/*`; new ones via `pnpm dlx shadcn@latest add <name>`. Never hand-roll a primitive shadcn provides. ADR `2026-06-06-adopt-shadcn-ui.md`.
17. Colour comes from Layer 2 semantic tokens only (`bg-primary`, `text-foreground`, `var(--state-denied-icon)`, …). Never a Layer 1 primitive (`--indigo-600`), never a `#hex` or `oklch()` literal in a component. ADR `2026-06-06-design-system-tokens.md`.
18. Reserved state colours: `--state-granted` green / `--state-denied` red / `--state-warning` amber / `--state-override` orange (distinct from amber) / `--state-info` slate. Scan, action and validation outcomes only, never decorative. `--primary` is blue-violet and never a state hue.
19. Inline `style={{...}}` is deprecated for colour and layout; use Tailwind utilities + `cn()`. Only dynamic values with no token (Konva positions) stay inline. No file touched after 2026-06-06 introduces new inline colour or layout.
20. `--color-*` variables are not tokens. The legacy aliases were removed on 2026-06-07 (ADR `2026-06-07-phase3-inline-style-migration.md`); the `--color-*` names in `@theme inline` only register Tailwind utilities. Reference Layer 2 names (`--primary`, `--foreground`, …) or their utilities.

## Code organization

21. All comments and JSDoc in English.
22. Each component and significant function in its own file.
23. Barrel exports in `src/lib/api/index.ts` and `src/lib/dal/index.ts` include every new public helper.
24. Shared components (2+ domains) in `src/components/shared/`; shadcn primitives in `src/components/ui/`. Never mixed.

## Storage

25. Photo I/O goes through `CardPhotoStorage` (`src/lib/storage/`). Three drivers over the AWS S3 SDK, selected by `STORAGE_DRIVER`: `s3`, `r2`, `minio`, each a shim over `S3CompatibleStorage`; a new provider is a new shim, never a new call site. Which driver, bucket and region each environment uses is defined in `docs/ENVIRONMENTS.md`, not here. Uploads are presigned PUTs per kind (`card-photo`, `card-design-image`, `member-avatar`, `tenant-logo`); reads are 15-minute signed GETs, except `/api/photos/holders/[code]`, which signs for 7 days behind a same-origin redirect (ADR `2026-09-08-photo-cache-version-token.md`). The DB stores object keys, never URLs; a key never reaches a client component, holder payloads redact it to a presence flag (ADR `2026-09-08-card-payload-photo-key-redaction.md`). Keys are `<tenantId>/<kind>/<ownerId>/<random>.<ext>`; the tenant prefix is the security primitive and `src/lib/storage/validation.ts` refuses any key outside it. Client-side optimisation per kind in `src/lib/images/`. ADRs `2026-04-27-photo-storage-r2-minio.md`, `2026-09-05-aws-s3-storage-driver.md`.

## Invitation flow

26. Member invitations live in `member_invitations`: `randomBytes(32)` hex token, 7-day expiry, e-mail via Resend. `/invitations/[token]` is public; the token is the authentication. ADR `2026-04-26-member-invitations.md`.

## System-provisioned rows

27. Rows with `is_system = true` on `field_definitions` / `action_definitions` are provisioned and retired only by server-side feature code. No user-facing surface may list, edit or delete them; retiring one sets `is_active = false`. The filter is applied at each consumer via `excludeSystemFields` / `excludeSystemActions` (`src/lib/fields/system.ts`), never inside the DAL read: `getHolderTypeWithFullSchema` stays unfiltered because the scan pipeline must see the system toggle. Operator action controls gate on `is_operator_visible` instead. ADR `2026-08-24-presence-control.md`.

## Environments and secrets

28. Every command targets local by default: `pnpm dev`, `test`, `db:migrate`, `db:seed` and every standalone script reach the Dockerized Postgres and MinIO. A remote database is reached only through a script whose name says so (`dev:prod`, `dev:branch`, `db:migrate:prod`, `db:studio:prod`, …), which injects `ALLOW_NEON_DB=1`; `assertDatabaseTarget` (`src/lib/db/guard.ts`) refuses a `neon.tech` host without it outside production. The flag never goes in an env file. ADR `2026-08-26-environment-topology.md`, `docs/ENVIRONMENTS.md`.
29. One set of secrets per environment: `BETTER_AUTH_SECRET` and `CRON_SECRET` differ in dev, test, Docker, the Neon branch and production. `RESEND_APIKEY` is set only in the Vercel project; when it is empty `deliverEmail` logs instead of sending. Only `.env`, `.env.development` and `.env.example` are committed; none holds a secret, and `.env` holds no `NEXT_PUBLIC_*` value (those live in `.env.development`, which only `next dev` loads).
