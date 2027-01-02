# ADR: The nightly backup is launched from Vercel

**Date**: 2027-01-02
**Status**: accepted
**Modules affected**: infrastructure

## Context

The nightly backup runs in GitHub Actions, where its credentials live. GitHub does not guarantee when a scheduled workflow starts: it can be hours late or dropped. The backup has to finish before the daily purge, or it no longer holds what the purge deletes. Vercel already runs the purge through a cron job.

## Decision

A Vercel cron at 01:00 UTC calls `/api/cron/launch-backup`, which starts the existing workflow through GitHub's `workflow_dispatch` API. The workflow keeps its own schedule as a second chance.

## Consequences

- **Positive:** the backup starts within a known hour, before the purge. Database, encryption and storage credentials stay in GitHub.
- **Negative / trade-offs:** production holds one GitHub token, `BACKUP_DISPATCH_TOKEN`, limited to this repository and to the "Actions" permission. It can expire, and nothing warns when it does. On a normal day there are two backups.
- **Follow-ups:** keep at least a full hour between both crons, because the Hobby plan runs a job at any minute of its hour.

## Alternatives considered

- **Only GitHub's schedule, at another time.** The delay does not depend on the minute chosen, so it would not fix it.
- **Running the dump inside a Vercel function.** It needs `pg_dump`, a scratch Postgres for the restore check, and every backup credential in the app.
- **An external cron service.** One more provider and account for the same token.
