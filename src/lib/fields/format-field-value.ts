/**
 * The one text rendering of a holder field value on the operator surfaces: the
 * last-scanned panel, the activity feed and the presence list.
 *
 * They used to carry a copy each and drifted: the panel never learned about
 * dates and printed `Sat Aug 28 2027 …`. A surface that needs a field value as
 * plain text calls this instead of formatting its own.
 *
 * Pure, with no server or React dependency. `photo` fields are not text and are
 * the caller's to render.
 */

const LOCALE = "es-ES";

/**
 * Dates are stored as midnights, in UTC or in Madrid depending on the machine
 * that wrote them. Read in Madrid, both fall on the intended day, and the server
 * (UTC on Vercel) renders the same text as the browser.
 */
const TIME_ZONE = "Europe/Madrid";

const TEXT = {
  YES: "Sí",
  NO: "No",
  DASH: "—",
} as const;

const DATE_FORMAT: Intl.DateTimeFormatOptions = {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: TIME_ZONE,
};

/**
 * Format a date field, e.g. "28 ago 2027".
 *
 * Both shapes are real: a live holder carries a `Date`, while a holder snapshot
 * (every feed row) freezes it as an ISO string.
 */
function formatDateValue(value: unknown): string {
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) {
    // A stored string that is not a date is still worth reading; an invalid
    // `Date` object has nothing to show.
    return value instanceof Date ? TEXT.DASH : String(value);
  }
  return date.toLocaleDateString(LOCALE, DATE_FORMAT);
}

/**
 * Format a field value for display.
 *
 * @param value - The value from `extractValue` or from a snapshot payload.
 * @param fieldType - The field definition's type.
 * @returns Display text; an em dash when the field has no value.
 */
export function formatFieldValue(value: unknown, fieldType: string): string {
  if (value === null || value === undefined) return TEXT.DASH;
  if (fieldType === "boolean") return value ? TEXT.YES : TEXT.NO;
  if (fieldType === "date") return formatDateValue(value);
  if (typeof value === "number") return value.toLocaleString(LOCALE);
  // A multi-select value is a string[]; `String()` would drop the spaces.
  if (Array.isArray(value)) return value.map((v) => String(v)).join(", ");
  return String(value);
}
