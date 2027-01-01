import "server-only";

import { Resend } from "resend";
import { buildLeadEmail } from "./email";
import type { Lead } from "./schema";

/**
 * Sends a lead by email. Returns false when it could not be delivered, so the
 * visitor is never told that a lost message arrived.
 *
 * Without mail settings, local and preview builds log the event (without
 * personal data) and report success so the form can be tried; production
 * reports a failure.
 */
export async function deliverLead(lead: Lead): Promise<boolean> {
  const { RESEND_API_KEY, LEADS_FROM, LEADS_TO } = process.env;

  if (!RESEND_API_KEY || !LEADS_FROM || !LEADS_TO) {
    if (isRealProduction()) {
      console.error("[leads] Mail settings are missing; the request was refused.");
      return false;
    }
    console.info(`[leads] Mail is not configured; "${lead.kind}" request not sent.`);
    return true;
  }

  const { subject, text, replyTo } = buildLeadEmail(lead);
  try {
    const { error } = await new Resend(RESEND_API_KEY).emails.send({
      from: LEADS_FROM,
      to: LEADS_TO,
      replyTo,
      subject,
      text,
    });
    if (error) console.error(`[leads] Resend refused the email: ${error.name}`);
    return !error;
  } catch (cause) {
    console.error(
      `[leads] Resend could not be reached: ${cause instanceof Error ? cause.name : "unknown"}`,
    );
    return false;
  }
}

/** Vercel previews also run with NODE_ENV=production; VERCEL_ENV tells them apart. */
function isRealProduction(): boolean {
  return (process.env.VERCEL_ENV ?? process.env.NODE_ENV) === "production";
}
