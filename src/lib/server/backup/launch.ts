/**
 * Starts the nightly database backup.
 *
 * The backup itself runs in GitHub Actions (`.github/workflows/nightly-backup.yml`),
 * which holds the database, encryption and storage credentials. This app only
 * asks GitHub to start it, because GitHub's own scheduler can be hours late.
 *
 * `BACKUP_DISPATCH_TOKEN` is a fine-grained GitHub token limited to this
 * repository with the single permission "Actions: write". Creating and renewing
 * it: `infra/backup/README.md`.
 */

import { AppError } from "@/lib/api/errors";

const WORKFLOW_DISPATCH_URL =
  "https://api.github.com/repos/manuelcubillo/acs_webapp/actions/workflows/nightly-backup.yml/dispatches";

/** The workflow's environment only accepts runs from this branch. */
const WORKFLOW_REF = "main";

const GITHUB_API_VERSION = "2026-03-10";
const REQUEST_TIMEOUT_MS = 10_000;

/** Logs the reason for the operator and returns the error the caller throws. */
function launchError(reason: string): AppError {
  console.error(`[backup] Could not start the nightly backup: ${reason}`);
  return new AppError(
    "Could not start the nightly backup",
    "BACKUP_LAUNCH_FAILED",
    502,
  );
}

/**
 * Asks GitHub to run the backup workflow. Resolves once GitHub accepts the
 * request; it does not wait for the backup to finish.
 *
 * @throws AppError (502) when the token is missing or GitHub does not accept.
 */
export async function launchNightlyBackup(): Promise<void> {
  const token = process.env.BACKUP_DISPATCH_TOKEN;
  if (!token) throw launchError("BACKUP_DISPATCH_TOKEN is not set");

  let response: Response;
  try {
    response = await fetch(WORKFLOW_DISPATCH_URL, {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": GITHUB_API_VERSION,
      },
      body: JSON.stringify({ ref: WORKFLOW_REF }),
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw launchError(error instanceof Error ? error.name : "network error");
  }

  // 401 = expired or revoked token, 403 / 404 = missing permission or repository.
  if (!response.ok) throw launchError(`GitHub answered ${response.status}`);
}
