import { DalError } from "@/lib/dal/errors";
import { AppError } from "./errors";

/** What the client reads when an error has no message written for it. */
export const UNEXPECTED_ERROR_MESSAGE = "An unexpected error occurred";

/**
 * Message of a caught error that may be sent to a browser.
 *
 * Only typed errors (`AppError`, `DalError`) carry a text written to be read by
 * a user. Anything else — a driver failure, whose message includes the SQL and
 * its parameters — is logged on the server and replaced by a generic text.
 * Use it wherever an error is returned as data instead of reaching
 * `actionHandler`, which applies the same rule.
 */
export function toPublicErrorMessage(err: unknown): string {
  if (err instanceof AppError || err instanceof DalError) return err.message;

  console.error("[toPublicErrorMessage] Unhandled error:", err);
  return UNEXPECTED_ERROR_MESSAGE;
}
