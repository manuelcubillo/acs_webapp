/**
 * Cron endpoint — GET /api/cron/launch-backup
 *
 * Starts the nightly database backup in GitHub Actions (see
 * `launchNightlyBackup`). Invoked once a day by Vercel Cron (`vercel.json`).
 *
 * Scheduled at 01:00 UTC because Vercel's Hobby plan runs a job at any minute of
 * its hour: the backup is always started before the 03:00 purge, so it still
 * holds what that purge deletes.
 *
 * Authentication: `Authorization: Bearer <CRON_SECRET>` (see `cron-auth.ts`).
 *
 * Response: 202 `{ success: true, data: { launched: true } }`,
 *           401 when the secret is missing / wrong,
 *           502 when GitHub does not accept the request.
 */

import type { NextRequest } from "next/server";
import { routeHandler, apiSuccess } from "@/lib/api";
import { launchNightlyBackup } from "@/lib/server/backup/launch";
import { assertCronRequest } from "@/lib/server/cron-auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return routeHandler(async () => {
    assertCronRequest(request);
    await launchNightlyBackup();
    return apiSuccess({ launched: true }, 202);
  });
}
