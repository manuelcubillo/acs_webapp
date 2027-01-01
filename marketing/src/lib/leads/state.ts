import type { LeadField } from "./schema";

/** What the server action tells the form after each attempt. */
export type LeadFormState =
  | { status: "idle" }
  | { status: "sent" }
  | {
      status: "error";
      message: string;
      fieldErrors: Partial<Record<LeadField, string>>;
      values: Record<LeadField, string>;
    };

export const INITIAL_LEAD_STATE: LeadFormState = { status: "idle" };
