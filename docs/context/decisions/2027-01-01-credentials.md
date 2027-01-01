# ADR: What opens the door is a credential, not the holder

**Date**: 2027-01-01
**Status**: accepted
**Modules affected**: scanning, holders, actions, card-designs, infrastructure

## Context

A holder's `code` was both its public number and what the reader sends. Replacing a lost card therefore meant either changing the holder's number, which breaks its links and history filters, or registering the holder again. A second way in, such as a phone pass, had nowhere to live. `2027-01-01-card-to-holder-rename.md` named the registered side; this ADR adds the other one.

Three facts shape the design. A USB reader only types text, so nothing tells a card from a phone. The Neon HTTP driver has no interactive transactions. Migration and deployment are separate steps, and a deployment may be rolled back.

## Decision

A `credentials` table holds what each holder can present, and operational scans resolve only there. `identifier` is unique per tenant whatever its type. A blocked credential is logged and denied, with no override. `holders.code` stays as the stable public number.

## Consequences

- **Positive:** a card can be replaced, or a second way in added, without touching the holder, its balance, its presence or its history. Cards already printed keep working: each existing holder gets one credential with its current code.
- **Two gates, kept apart:** the lifecycle gate judges the holder, the credential gate judges the card. The credential is checked first. Resuming a paused scan checks it again, from the scan's own log row.
- **Manual actions are not gated by the credential.** They act on the holder from its page, with no card involved; the dashboard just stops offering them after a refused scan.
- **Creation is one statement** (a data-modifying CTE), so a holder cannot exist without a credential. Renaming a holder's code moves the credential that carried the old one in one statement too.
- **Tenant isolation in the database:** the composite foreign key `(holder_id, tenant_id)` rejects a credential on another tenant's holder.
- **Negative / trade-offs:** two temporary triggers on `holders` create or rename the credential when the previous version writes only the holder. The current version does not depend on them. Once a card has been blocked, rolling back to a version without credentials would accept it again.
- **Follow-ups:** management screen and clean-up, in `OPEN.md`.

## Alternatives considered

- **Scan by credential and fall back to `holders.code`.** Safer on the day of the change, but a replaced card would keep opening for ever.
- **Identifier unique per type.** More permissive, but the door cannot know the type, so a scan could match two holders.
- **Let the tenant's override setting apply to blocked credentials.** Consistent with inactive holders, but blocking a lost card is pointless if it can be waved through.
- **Create the credential only through the trigger.** Less code, but it would hide a rule of the domain in the database and could not be removed later.

## Phase 2 (2027-01-01): managing credentials

Administrators add, block, reactivate and replace a holder's cards from its page. Decisions taken there:

- **A credential is never deleted, only blocked.** Its identifier stays taken for ever, so a lost card is refused by name and cannot be given to somebody else by accident. Reactivating covers the card that turns up.
- **A new `credential` log type** records each change in the same statement that makes it. `lifecycle` was considered, but it means the holder's status and its rows are read as `from → to`. Identifiers are stored as text: the row must read the same later.
- **Renaming a holder's code moves its first credential only while it is active.** Moving a blocked one would block the new code and forget the lost card. The temporary trigger follows the same rule (migration 0025).
- **A card may not reuse another holder's `code`**, even when the constraint would allow it: on screen they would be the same number.
- **Reading the card is the default, generating a code is opt-in.** A reader ends with Enter; with generation on by default, reading a card would register a different code.
- **Rolling back** to the version without management is safe, blocks included: that version already refuses them.
