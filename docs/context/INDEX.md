# Context Index

Router for tasks. Read `foundation/` once per session, then only the modules the matching row names. Rows route to modules only; an ADR is reached through the module that cites it.

## Task routing

| Task keyword / intent | Modules to read |
| --- | --- |
| Card design, design editor, layout, Konva, PNG export, passbook | `card-designs`, `holder-types`, `fields` |
| Action definition, auto-action, execute action | `actions`, `fields`, `holder-types` |
| Action override flow, `allow_override_on_error` | `actions`, `dashboard` (setting lives in `dashboard_settings`) |
| Guest-invitation accounting (invitation scan strategy), guest entry/exit, half-invitation refund, 5-hour window, `compra_invitaciones` | `actions` |
| Scan, scanner, reader, QR, external reader, credential, blocked or lost card | `scanning`, `actions`, `dashboard` |
| Operational vs informational consultation | `scanning`, `actions`, `holders` |
| Field type, field definition, renderer, input | `fields`, `validations` |
| Field validation rule, validation engine | `validations`, `fields` |
| Holder CRUD, holder list, holder search, holder profile | `holders`, `fields` |
| Photo, upload, storage, webcam, crop, photo route, photo download, unused photo cleanup | `photos`, `infrastructure`, `fields` |
| Archive, trash, restore, lifecycle, retention, purge | `lifecycle`, `holders`, `holder-types` |
| Retention settings UI, edit `archive_retention_days` | `auth-tenants`, `lifecycle` |
| Purge job, cron endpoint, scheduled job, Vercel Cron, deploy cron | `infrastructure`, `lifecycle` |
| Scan/action behaviour by holder status, lifecycle gate, deny archived, override inactive | `lifecycle`, `actions`, `scanning` |
| Status controls in edit, activate/deactivate/archive holder or type, filter holders by status | `lifecycle`, `holders`, `holder-types` |
| Trash view, archived list, restore from trash, permanent/hard delete, empty trash | `lifecycle`, `holder-types`, `auth-tenants` |
| Presence, Recinto, occupancy, toggle, who is inside | `presence`, `actions`, `holder-types`, `fields` |
| System field / system action, `is_system`, `is_operator_visible` | `presence`, `actions`, `fields` |
| HolderType wizard, holder type definition | `holder-types`, `fields`, `actions`, `validations` |
| Activity feed, summary fields, dashboard settings | `dashboard`, `holders` |
| Feed grouping, scan correlation, `scanLogId`, `action_logs.metadata` | `dashboard`, `actions`, `holders` |
| Last-scanned-holder panel, ActiveHolderZone grid, two-row photo cell | `dashboard` |
| History, audit log, export, filter logs | `history`, `dashboard` (shared table), `actions` (log producers) |
| Holder snapshot, frozen holder state, `holder_snapshots`, `card_edit` log, "values at the time", audit mutating retroactively | `holder-snapshots`, `actions`, `history` |
| History Detail column, multi-field diff, `diffSnapshots`, why a filtered row shows a different value, log-type filter | `history`, `holder-snapshots` |
| Feed shows the wrong value, the two feed producers disagree, `projectSnapshotFields` | `dashboard`, `history`, `holder-snapshots` |
| Role, permission, member, tenant, guard | `auth-tenants`, `<affected module>` |
| Tenant scoping, ownership check, `tenantId` in a DAL function, cross-tenant access | `auth-tenants`, `<affected module>` |
| Member invitation, accept invitation, account deletion, departure feedback | `auth-tenants` |
| DB migration, schema change, Drizzle | `infrastructure`, `<affected module>` |
| Deploy, env vars, build, Node version | `infrastructure` |
| Which database or bucket a command hits, `.env` files, secrets, local vs prod, Neon branch | `docs/ENVIRONMENTS.md` (reference), `infrastructure` |
| Shared components, cross-holder-type field filtering | `fields`, `holders` |
| Design system, tokens, theming, brand swap, dark mode, shadcn primitive | `foundation/02-conventions.md` (constraints #16–#20) |

## If the task doesn't match any row above

1. Re-read the task statement and extract the affected DB tables.
2. Each table maps to a module (see `foundation/01-architecture.md` §1).
3. Read those modules. If still unclear, ask the user before coding.

## After finishing a task

Follow `UPDATE-PROTOCOL.md`; `pnpm docs:check` must pass. Do not skip it.
