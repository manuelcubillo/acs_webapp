# 03 · Glossary

**Last verified**: 2026-09-22 @ dbc2269

## Entities

**Tenant** — an organization owning card types, cards, members and settings; isolated by `tenant_id`.

**Member** — A user associated with a tenant, carrying a `role` (`operator`, `admin`, `master`). Users can belong to multiple tenants via `tenant_members`; the session carries exactly one (`user.tenant_id`) and there is no switcher.

**CardType** — template for a family of cards: fields, actions, scan validations, feed and grid configuration, optional design links. Built in the 5-step wizard. Belongs to one tenant.

**Card** — an instance of a CardType: client-facing `code` (unique per tenant), a `status`, one `FieldValue` per `FieldDefinition`.

**FieldDefinition** — a field on a CardType: `name`, `label`, `field_type`, required flag, position, `validation_rules`. Never hard-deleted; `field_type` is frozen once values exist.

**FieldValue** — one field of one card, in the typed column for its type.

**ActionDefinition** — a named action on a CardType: `action_type`, `target_field_definition_id`, `config` (`{ amount }` for increment / decrement, default 1), `is_auto_execute`, `is_operator_visible`.

**ActionLog** — a row of `action_logs`; `log_type` is `scan`, `action`, `lifecycle` or `card_edit`. Action rows carry `before_value` / `after_value` in `metadata`.

**ScanValidation** — a per-field rule on a CardType, evaluated against the card's current values at scan time; severity `error` | `warning`. Informational (constraint #9).

**CardSnapshot** — immutable copy of a card's field state; each log row points at the one it observed (`01-architecture.md` §5).

## Flows

**Operational scan** — logged, runs auto-actions, appears in the feed. Entry: the dashboard search bar, by typed code or HID reader.

**Informational consultation** — read-only lookup; not logged, no auto-actions, not in the feed. Entry: `/cards/[code]` by any route, including the `/cards/scan` page.

**Auto-action** — an action with `is_auto_execute`, run on every operational scan; sequential, stops at the first failure.

**Override flow** — with `dashboard_settings.allow_override_on_error = true`, an error-level failure pauses the run and a modal lets the operator continue explicitly; the decision is logged as `operator_override` in `metadata`.

**Summary field** — a field chosen per card type (`card_type_summary_fields`) for the feed row and the card list's default columns.

**Activity feed** — time-ordered `scan` and `action` rows of the tenant, read through `getActivityFeed`.

**Scan mode** — tenant setting `camera` | `external_reader` | `both`; drives the `/cards/scan` page.

**Presence control** — per-CardType feature answering "who is inside now?": a designated boolean (`card_types.presence_field_definition_id`) flipped by an auto-executed toggle. One wizard checkbox; provisioned server-side; read at `/presence` ("Recinto"). State, not events.

**Toggle action** — `action_type` that flips a boolean: `!(current ?? false)`. Any boolean field. Renders as a `Switch`.

**System field / action** — `is_system = true`: provisioned and retired by feature code, hidden from every configuration surface, never hard-deleted (constraint #27).

**Operator-visible action** — `is_operator_visible = true`: a control on the card detail and the dashboard panel. Independent of `is_auto_execute`.

**Common field definitions** — fields sharing `name` + `field_type` across the given card types: `getCommonFieldDefinitions` (`src/lib/dal/common-fields.ts`), photo fields excluded. Feeds the cross-type field filters of the card list and `/history`; merging duplicate columns is `mergeFieldColumns`, client-side.

## Roles

**Operator** — scan, view, execute actions. **Admin** — + card CRUD, member management. **Master** — + card types, dashboard and tenant settings, override policy.

## Technical terms

**Server Action** — server function called from a client component; all mutations, wrapped by `actionHandler`. **DAL** — `src/lib/dal/<domain>.ts`; accepts `tenantId`, throws typed errors. **actionHandler** — `src/lib/api/response.ts`; normalises errors into `{ success, data?, error?, code?, fieldErrors? }`. **Lazy DB proxy** — `src/lib/db/index.ts`; connects on first use, never at build.
