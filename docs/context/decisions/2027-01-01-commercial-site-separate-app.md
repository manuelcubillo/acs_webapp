# ADR: The commercial site is a separate application in `marketing/`

**Date**: 2027-01-01
**Status**: accepted
**Modules affected**: infrastructure

## Context

The product needs a public site to explain what it does and receive demo requests. The SaaS application holds sessions and personal data of residents, and every merge to `main` deploys it. The site has another audience, another look (the brochure's) and another pace of change. Its name and domain are not decided yet.

## Decision

The commercial site is a standalone Next.js application in `marketing/`, with its own `package.json`, lockfile, design tokens and Vercel project. It imports nothing from `src/`, and the SaaS application imports nothing from it. Constraints #16–#19 (shadcn primitives, tokens, state colours) keep applying to `src/`; in `marketing/` the tokens are those of `marketing/src/app/globals.css` and the few controls it needs are native HTML.

## Consequences

- **Positive:** the site cannot break the application, and it has no access to its database, sessions or secrets. Its dependencies can be updated on their own.
- **Negative / trade-offs:** shared dependencies appear in two lockfiles and a visual change in one application does not reach the other.
- **Follow-ups:** the root configuration must keep ignoring the folder (`tsconfig.json`, `eslint.config.mjs`, `.dockerignore`, and `@source not` in `src/app/globals.css`, without which Tailwind adds the site's classes to the application's stylesheet).

## Alternatives considered

- **A route group inside the SaaS application:** one deployment, but public traffic, brand and releases would be tied to the application with the residents' data.
- **A pnpm workspace with a shared token package:** the two looks differ on purpose, so there is nothing to share yet, and it would change the application's lockfile and build.
- **Another repository:** same isolation with more to maintain for one person.
