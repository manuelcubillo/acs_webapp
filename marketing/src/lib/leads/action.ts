"use server";

import { headers } from "next/headers";
import { FORM } from "@/content/home";
import { deliverLead } from "./deliver";
import { createRateLimiter } from "./rate-limit";
import { LEAD_FIELDS, leadSchema, type LeadField } from "./schema";
import type { LeadFormState } from "./state";

/** Five requests every ten minutes from the same address. */
const limiter = createRateLimiter(5, 10 * 60 * 1000);

/** Reads a text entry; files and missing entries count as empty. */
function readText(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

/** Validates and delivers either contact form. */
export async function submitLeadAction(
  _previous: LeadFormState,
  form: FormData,
): Promise<LeadFormState> {
  // People cannot see this field, so only a bot fills it in. Report success to
  // avoid telling it what gave it away.
  if (readText(form, "website") !== "") return { status: "sent" };

  // Echoed back so a failed attempt never empties the form.
  const values = Object.fromEntries(
    LEAD_FIELDS.map((field) => [field, readText(form, field)]),
  ) as Record<LeadField, string>;

  const parsed = leadSchema.safeParse({ ...values, kind: readText(form, "kind") });
  if (!parsed.success) {
    const fieldErrors: Partial<Record<LeadField, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = LEAD_FIELDS.find((name) => name === issue.path[0]);
      if (field) fieldErrors[field] ??= issue.message;
    }
    return { status: "error", message: FORM.errors.invalid, fieldErrors, values };
  }

  const requestHeaders = await headers();
  const address =
    requestHeaders.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  if (!limiter.allow(address)) {
    return { status: "error", message: FORM.errors.rateLimited, fieldErrors: {}, values };
  }

  return (await deliverLead(parsed.data))
    ? { status: "sent" }
    : { status: "error", message: FORM.errors.delivery, fieldErrors: {}, values };
}
