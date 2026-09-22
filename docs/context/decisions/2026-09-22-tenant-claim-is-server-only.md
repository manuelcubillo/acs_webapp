# ADR: The session's tenant claim is server-only

**Date**: 2026-09-22
**Status**: accepted (supersedes the `auth.api.updateUser` mechanism clause of `2026-04-25-tenant-bootstrap-best-effort.md`; that ADR's sequencing and compensating delete stand)
**Modules affected**: auth-tenants

## Context

`user.tenant_id` is the tenant of record: `requireRole` (`src/lib/api/auth.ts`) reads it from the session before re-checking `tenant_members`. It is declared as a Better Auth additional field in `src/lib/auth.ts`, and Better Auth 1.5 lets a session holder write any declared field through `POST /api/auth/update-user`, and an unauthenticated caller set one in the `sign-up` body. Both were reproduced against the local test database: the column took whatever UUID was posted. Today that only locks the writer out, because the guards re-read membership — but the whole tenancy boundary hangs on a value the client can set.

Marking the field `input: false` closes both endpoints and also blocks the server's own call: `parseUserInput` runs for `auth.api.*` exactly as for a request, so onboarding's `auth.api.updateUser` began failing with `FIELD_NOT_ALLOWED`, and its compensating delete removed the tenant it had just created. The claim therefore needs a write path that does not go through a Better Auth endpoint — which is what invitation acceptance and member creation already do.

## Decision

`tenantId` is declared `input: false`, so no Better Auth endpoint accepts it from a request. Server code sets the claim by writing the `user.tenant_id` column directly; `createTenantWithMasterAction` now does so, like the invitation and member paths. The claim names the caller's tenant, it never grants it: the guards keep re-reading `tenant_members` on every call.

## Consequences

- **Positive:** the value every guard trusts is no longer client-writable, through either endpoint. Onboarding, both invitation paths and member create / remove are covered by `src/lib/__tests__/tenant-claim.integration.test.ts`.
- **Negative / trade-offs:** the claim is now written in four places instead of one, none of them type-checked against Better Auth. A direct write does not refresh the session cookie, which is safe only while the user row is read from the database on every `getSession`; enabling `session.cookieCache` later would strand the claim in the cookie until re-login, and the onboarding test is what would catch it.
- **Follow-ups:** `tenantId` passed to `auth.api.signUpEmail` is now ignored — the `as any` casts in `src/lib/actions/invitations.ts` and `src/lib/actions/members.ts` still send it. The external API's `x-tenant-id` is a separate hole, tracked in `docs/context/OPEN.md`.

## Alternatives considered

- **Keep `auth.api.updateUser` and reject only client-originated writes.** Rejected: Better Auth 1.5 offers no hook that separates a server call from a request; `parseUserInput` sees both alike, and a `databaseHooks` guard would block the server's own write too.
- **Leave the field writable, since the guards re-verify membership.** Rejected: that makes membership re-checking load-bearing forever, and any future path that trusts the claim without it becomes cross-tenant access.
- **Move the claim out of `user` into a server-issued session field.** Rejected: a schema and session-shape change for a boundary that `input: false` plus a column write already closes.
