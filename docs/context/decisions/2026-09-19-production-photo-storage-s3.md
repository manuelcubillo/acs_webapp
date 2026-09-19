# ADR: Production photo storage is AWS S3

**Date**: 2026-09-19
**Status**: accepted (supersedes the production-store clause of `2026-04-27-photo-storage-r2-minio.md` and the "Production stays on R2" clause of `2026-09-05-aws-s3-storage-driver.md`)
**Modules affected**: infrastructure, fields

## Context

`2026-04-27-photo-storage-r2-minio.md` chose Cloudflare R2 for production. `2026-09-05-aws-s3-storage-driver.md` added an `s3` driver and stated that production stayed on R2. The commit that shipped it, `9493a71`, is titled "feat: AWS S3 as a third storage driver, and migrate production to it", and production has run on S3 since 2026-09-05. A local `.env.prod` kept pointing at R2 until 2026-09-16 because every document still said R2. Production moved to S3 because of problems with Cloudflare R2.

## Decision

Production photo storage is AWS S3 since 2026-09-05. Which driver, bucket and region each environment uses is recorded only in `docs/ENVIRONMENTS.md` («Hechos de producción»); no ADR, module or foundation file restates those values.

## Consequences

- **Positive:** a provider change is one edit in one table; the 2026-09-05 contradiction is closed.
- **Negative / trade-offs:** S3 bills egress per GB, the cost `2026-04-27` rejected S3 for.
- **Follow-ups:** two other `2026-04-27` clauses no longer describe the system. Reads go through stable photo routes (`2026-07-17-stable-photo-routes.md` and the ADRs after it), not signed GETs embedded in the page payload. The weekly orphan janitor was never built; it is tracked in `docs/context/OPEN.md`.

## Alternatives considered

- Edit the two earlier ADRs in place: rejected, ADR bodies are never edited.
- Rely on `docs/ENVIRONMENTS.md` alone and leave the ADRs contradicting it: rejected, the 2026-09-05 → 2026-09-16 `.env.prod` incident happened exactly that way.
