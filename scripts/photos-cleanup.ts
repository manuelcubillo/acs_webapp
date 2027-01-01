/**
 * Count, and optionally delete, the stored photos nothing uses.
 *
 * The daily job does this on its own in production, but refuses when there are
 * more unused photos than `PHOTO_CLEANUP_MAX_DELETIONS`. This is how a person
 * looks at that number and confirms it:
 *
 *   pnpm photos:cleanup                       # local: count only
 *   pnpm photos:cleanup:prod                  # production: count only
 *   pnpm photos:cleanup:prod --delete=<n>     # production: delete, if at most n
 *
 * `--delete` takes the number the count reported, so what gets deleted is what
 * was seen: if it grew in between, nothing is deleted.
 *
 * ⚠️ The database and the bucket must belong to the same environment. Another
 * database would make live photos look unused, so deleting from a local
 * database is refused unless the bucket is the local MinIO too.
 */

import "./load-env";

import { sweepUnusedPhotos } from "../src/lib/server/photo-cleanup";

/** Parse `--delete=<n>`; null means count only. */
function parseLimit(args: string[]): number | null {
  if (args.length === 0) return null;
  const match = args.length === 1 ? /^--delete=(\d+)$/.exec(args[0]) : null;
  if (!match) throw new Error("Usage: photos:cleanup [--delete=<n>]");
  return Number(match[1]);
}

/** Refuse to delete from a remote bucket by judging it with a local database. */
function assertSameEnvironment(): void {
  const databaseIsLocal = process.env.DB_DRIVER === "local";
  const bucketIsLocal = process.env.STORAGE_DRIVER === "minio";
  if (databaseIsLocal !== bucketIsLocal) {
    throw new Error(
      "The database and the bucket belong to different environments " +
        `(DB_DRIVER=${process.env.DB_DRIVER}, STORAGE_DRIVER=${process.env.STORAGE_DRIVER}).`,
    );
  }
}

async function main(): Promise<void> {
  const limit = parseLimit(process.argv.slice(2));
  const databaseHost = new URL(process.env.DATABASE_URL ?? "").host;
  console.log(`Database: ${databaseHost}`);
  console.log(`Bucket:   ${process.env.STORAGE_DRIVER} ${process.env.S3_BUCKET}`);
  if (limit !== null) assertSameEnvironment();

  const result = await sweepUnusedPhotos(
    limit === null ? { dryRun: true } : { maxDeletions: limit },
  );
  console.table(result);

  const ok = result.status === "completed" || result.status === "dry_run";
  if (!ok || result.failed > 0) process.exitCode = 1;
}

main()
  // The local driver keeps a connection pool open, which would hold the process.
  .then(() => process.exit())
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
