# ADR: `src/proxy.ts` is a cookie redirect, not an auth layer

**Date**: 2026-09-22
**Status**: accepted

**Modules affected**: auth-tenants, infrastructure

## Context

`CLAUDE.md`, `foundation/01-architecture.md`, `foundation/02-conventions.md`, `modules/infrastructure.md` and `modules/auth-tenants.md` all stated "no middleware — `src/middleware.ts` does not exist". The filename claim is true and the system claim is false: Next 16 renamed the convention, `PROXY_FILENAME = 'proxy'` (`node_modules/next/dist/lib/constants.js`), and `src/proxy.ts` has been in the tree since the first commit. It redirects a request under `/dashboard/:path*` to `/login` when `getSessionCookie` finds no cookie.

Verified against `pnpm dev`: `GET /dashboard` with no cookie answers 307 with no router headers (the proxy answered); with a syntactically valid but bogus `better-auth.session_token` it answers 307 carrying `Vary: rsc` and a stylesheet preload — the request reached the page, and `src/app/(dashboard)/layout.tsx` redirected it. That layout guards session, tenant claim and live `tenant_members` row for the whole route group, so the proxy front-runs a check that already exists, for one route prefix.

## Decision

`src/proxy.ts` stays, limited to one rule: a request under `/dashboard/:path*` with no Better Auth session cookie is redirected to `/login`. It reads no session, queries no database and grants nothing — authorisation stays in the page guards, which run on every request it lets through. Adding any authorisation logic to it requires a new ADR.

## Consequences

- **Positive:** the documents describe the tree. The rule future features must respect ("no auth logic in middleware") now names the file it applies to instead of a file that does not exist, and `docs-check` C13 stops warning on a path asserted to be absent.
- **Negative / trade-offs:** a cookie-presence test is not authentication — an expired, revoked or hand-written cookie passes it, and only the page guard denies. Reading `proxy.ts` alone invites mistaking it for a gate, which is why the limit is written here. Its matcher covers `/dashboard/:path*` only, so `/cards`, `/history` and every other dashboard route redirect from the layout instead, with different response headers for the same denial.
- **Follow-ups:** a new authenticated route tree outside `/dashboard` needs no matcher change, because the `(dashboard)` layout is what guards; changing the matcher is only ever a performance decision.

## Alternatives considered

- **Delete the file** (its behaviour is a strict subset of the layout guard). Rejected: it answers the commonest unauthenticated hit before React renders anything, and nothing is gained by removing it.
- **Leave the documents as they were.** Rejected: "no middleware" is filename-true and system-false, exactly the drift the 2026-09-18 audits were run to remove.
- **Move the session check itself into the proxy.** Rejected: it would run on the Edge runtime against the Neon HTTP driver for every dashboard request, duplicate the membership re-read the guards own, and make the tenancy boundary depend on two implementations.
