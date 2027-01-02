/**
 * Shared authentication for the `/api/cron/*` endpoints.
 *
 * These jobs have no session. The scheduler proves itself with the header
 * `Authorization: Bearer <CRON_SECRET>`, which Vercel Cron adds on its own when
 * `CRON_SECRET` is set in the project.
 */

import { timingSafeEqual } from "node:crypto";
import { AuthenticationError } from "@/lib/api/errors";

/**
 * Throws `AuthenticationError` (401) unless the request carries the secret.
 * Constant-time compare; fails closed when `CRON_SECRET` is unset.
 */
export function assertCronRequest(request: Request): void {
  const secret = process.env.CRON_SECRET;
  const provided = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);

  // timingSafeEqual throws on length mismatch; the length is not secret.
  if (
    !secret ||
    provided.length !== expected.length ||
    !timingSafeEqual(provided, expected)
  ) {
    throw new AuthenticationError("Invalid or missing cron secret");
  }
}
