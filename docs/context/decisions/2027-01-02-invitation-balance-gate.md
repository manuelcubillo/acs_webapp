# ADR: A guest entry without invitation balance needs an authorisation

**Date**: 2027-01-02
**Status**: accepted
**Modules affected**: actions, scanning, dashboard, holders

## Context

ADR `2026-08-27-invitation-accounting.md` left rule R3 as a follow-up: on the invitation tenant a guest entry spends a unit whatever the balance. The agreed behaviour is a warning at scan time, a real block when the guest's entry is registered that an operator can authorise, and an exit that is never blocked. That ADR already found that `scan_validations` cannot express it (each rule reads one field and all must pass, while either counter can pay an entry), that a strategy cannot tell a first attempt from an authorised retry, and that a check in each caller would be skipped by the external route.

## Decision

A strategy may return a `refusalReason` from `handleAction`, and `executeAction` then writes nothing unless the tenant allows overriding and the operator's `overrideValidationErrors` names that very reason. A strategy may also contribute checks to the scan result through the pure `getScanChecks`, merged by `validateHolderScan`, which replaces direct calls to `validateScan` on every surface that evaluates a holder. The invitation strategy uses both, in duration and in purchase mode.

## Consequences

- **Positive:**
  - No entry point can skip the gate, and the strategy needs to know nothing about overrides.
  - An operator who confirmed something else (a switched-off holder, a failed validation) has not authorised spending without balance: the server asks again with the new reason, and the log keeps both.
  - The settings and the strategy key are read in queries that already existed or ran in parallel, so a scan waits no longer.
- **Negative / trade-offs:**
  - With `allow_override_on_error` off there is no way through: the guest's entry is refused until the balance is topped up.
  - A strategy that wrote an auxiliary field before refusing would leave that write behind. The contract forbids it; nothing enforces it.
  - If guest entry were ever set to auto-execute, a refusal would stop the sequence like any failed action instead of opening the modal. It is a manual action today.
  - Two simultaneous entries on one holder can still read the same balance (constraint #13).
- **Follow-ups:** none.

## Alternatives considered

- **Throw from inside the strategy** — rejected: it would need the override policy and the operator's answer in its context, and each strategy would repeat the same decision.
- **Accept `operatorOverride` alone as the authorisation** — rejected: that flag travels for any confirmed reason, so it would approve a debt the operator never saw.
- **Two `scan_validations` rows** — rejected in ADR `2026-08-27`: a holder with only half credits would be refused.
