# ADR: Cards become holders

**Date**: 2027-01-01
**Status**: accepted
**Modules affected**: holders, holder-types, holder-snapshots, infrastructure, and every module that names them

## Context

A "card" row held two things at once: who is registered (field values, type, status, history) and what they present at the door (the code). Giving someone a second way in, such as a phone pass or an NFC tag, or replacing a lost card while keeping the history, needs those to be separate. The registered side needs a name first. It is not always a person: some tenants register dwellings or vouchers. `user` and `member` already mean something else here. The rename touches most of the code, so it ships alone, without behaviour changes, before credentials exist.

Migrating and deploying are two separate steps, and a deployment may be rolled back, so the previous application version has to work on the new schema.

## Decision

The registered entity is called **holder** in code, schema, routes and docs, and «titular» in the UI; "card" and «carnet» are left for the physical object. Migration `0023_card_to_holder.sql` only renames, and leaves an updatable view under each old table name until the clean-up delivery.

## Consequences

- **Positive:** credentials can be added as a table that points at `holders`. Migration and deployment need no downtime, and rolling back the application needs no database change.
- **Negative / trade-offs:** five tables keep their own name, and no view can stand in for them, so their columns stay `card_id`, `card_type_id` and `card_snapshot_id` in the database. Drizzle maps them to the new names; raw SQL must use the old ones. The constraint `cards_tenant_code_unique` also stays, because both versions recognise a code collision by it.
- **Names that stay for good:** the snapshot payload keys `cardTypeId` / `cardTypeName` (they are hashed), the `card_edit` log type, `metadata.cardCode`, `cascaded_from_card_type_id`, the `cards` segment of photo keys, and everything in `card-designs`. They are stored data, or they name the physical card.
- **Follow-ups:** the clean-up in `OPEN.md`. Redirects from the old routes are temporary (307), so a rollback does not meet cached permanent ones.

## Alternatives considered

- **Rename everything, with no views.** Simpler schema, but the running version would break from the migration until the deployment, and a rollback would need a reverse migration.
- **Rename only in the code and keep the old tables.** No migration risk, but the mismatch would be permanent and would grow with the credentials table.
- **Rename and add credentials together.** One deployment fewer, but a mechanical diff of this size would hide the change in scanning behaviour.

## Phase 2 (2027-01-02): clean-up

The views, the credential triggers of `2027-01-01-credentials.md`, the redirects from the old routes and the last `card_*` columns and constraint are gone. "Names that stay for good" still stands.

- **Two migrations, because their risks differ.** `0026_drop_holder_compat.sql` removes what no deployed version uses. `0027_holder_columns.sql` renames columns that the running version reads, so it runs when the new build is ready to go out.
- **A short interruption was accepted for 0027.** Avoiding it would mean moving five tables behind views that carry both names, and a later migration to undo that: more risk, in the scan path, than the moment it saves.
- **Rolling back past this point takes two steps:** the reverse migration of 0027 and the previous deployment. A version older than credentials also needs the reverse of 0026.
- **A holder written by hand in SQL needs its credential written too.** Nothing creates it in the background any more.
