# ADR: Daily cleanup of unused photos

**Date**: 2027-01-01
**Status**: accepted
**Modules affected**: photos, lifecycle, infrastructure

## Context

Every upload gets a new random key, and nothing deleted objects: a purged card, a replaced photo and an upload whose form was never saved all left their file in the bucket for good. ADR `2026-04-27-photo-storage-r2-minio.md` announced a janitor that was never built. One object can be used by several cards, so "delete the card's photo" is only safe after checking every other user of it.

## Decision

The daily purge job ends with a sweep that lists the bucket, reads every object key the database uses, and deletes the unused objects older than 7 days. It runs only on the production deployment, and deletes nothing when more than 200 objects qualify or when the database uses none of the bucket's objects; above the limit a person confirms with `pnpm photos:cleanup:prod --delete=<n>`. Keys held only by `card_snapshots` count as unused.

## Consequences

- **Positive:** one mechanism covers purge, replacement and abandoned uploads, and a failed deletion is retried the next day.
- **Positive:** a photo shared by several cards stays until the last one stops using it.
- **Negative / trade-offs:** a new column holding an object key must be added to `loadReferencedPhotoKeys`; forgetting it deletes live photos. The limit contains that mistake, and bucket versioning allows recovery while old versions are kept.
- **Negative / trade-offs:** showing the photo a card had in the past is no longer possible once it has been replaced. No surface does it today.
- **Negative / trade-offs:** a large purge exceeds the limit and waits for a person. The refusal goes to the server log as an error and to the endpoint's response.
- **Follow-ups:** self-hosted deployments (Docker, MinIO) are not cleaned automatically; `pnpm photos:cleanup` works there.

## Alternatives considered

- **Delete at the moment of purging or replacing.** Immediate, but a failed deletion is forgotten once the row is gone, abandoned uploads are never covered, and each new write path has to remember to do it.
- **A bucket lifecycle rule.** The store cannot know which objects the database uses.
- **Enable it with an environment variable.** One more switch to forget; `VERCEL_ENV` is set by the platform.
