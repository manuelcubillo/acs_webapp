/**
 * Field Values DAL
 *
 * Helpers for mapping dynamic field values to/from their typed database
 * columns.
 */

import { ValidationError } from "./errors";
import type { FieldType, FieldValue } from "./types";

// ─── Type → column mapping ─────────────────────────────────────────────────

/** Column payload shape written to the `field_values` table. */
interface TypedColumnPayload {
  valueText?: string | null;
  valueNumber?: number | null;
  valueBoolean?: boolean | null;
  valueDate?: Date | null;
  valueJson?: unknown;
}

/**
 * Map a runtime value to the correct typed database column
 * based on the field definition's `fieldType`.
 *
 * @param fieldType - The field type from the definition.
 * @param value     - The runtime value to persist.
 * @returns An object with exactly one typed column set and the rest nulled.
 * @throws {ValidationError} If the value doesn't match the expected type.
 */
export function mapValueToColumn(
  fieldType: FieldType,
  value: unknown,
): TypedColumnPayload {
  // Start with all columns null to ensure clean writes.
  const base: TypedColumnPayload = {
    valueText: null,
    valueNumber: null,
    valueBoolean: null,
    valueDate: null,
    valueJson: null,
  };

  // Allow explicit null / undefined — clears the value.
  if (value === null || value === undefined) {
    return base;
  }

  switch (fieldType) {
    case "text":
    case "photo": {
      if (typeof value !== "string") {
        throw new ValidationError(
          `Expected string for field type "${fieldType}", got ${typeof value}`,
        );
      }
      return { ...base, valueText: value };
    }
    /**
     * A select holds EITHER a single option (`value_text`) or several
     * (`value_json`), dispatched on the runtime shape rather than on the
     * field's `allowMultiple` rule — this function only receives `fieldType`,
     * and the shape is self-describing on the way back out.
     *
     * Single values therefore keep the exact storage they have always had, so
     * every existing row, filter and snapshot is untouched by multi-select.
     */
    case "select": {
      if (Array.isArray(value)) {
        const invalid = value.find((v) => typeof v !== "string");
        if (invalid !== undefined) {
          throw new ValidationError(
            `Expected an array of strings for field type "select", got ${typeof invalid}`,
          );
        }
        // An emptied multi-select clears the row rather than storing `[]`,
        // so "no selection" has one representation instead of two.
        return value.length > 0 ? { ...base, valueJson: value } : base;
      }
      if (typeof value !== "string") {
        throw new ValidationError(
          `Expected string or string[] for field type "select", got ${typeof value}`,
        );
      }
      return { ...base, valueText: value };
    }
    case "number": {
      if (typeof value !== "number" || Number.isNaN(value)) {
        throw new ValidationError(
          `Expected number for field type "number", got ${typeof value}`,
        );
      }
      return { ...base, valueNumber: value };
    }
    case "boolean": {
      if (typeof value !== "boolean") {
        throw new ValidationError(
          `Expected boolean for field type "boolean", got ${typeof value}`,
        );
      }
      return { ...base, valueBoolean: value };
    }
    case "date": {
      if (!(value instanceof Date) && typeof value !== "string") {
        throw new ValidationError(
          `Expected Date or ISO string for field type "date", got ${typeof value}`,
        );
      }
      const date = value instanceof Date ? value : new Date(value);
      if (Number.isNaN(date.getTime())) {
        throw new ValidationError(`Invalid date value: ${String(value)}`);
      }
      return { ...base, valueDate: date };
    }
    default: {
      // Fallback: store as JSON.
      return { ...base, valueJson: value };
    }
  }
}

/**
 * Extract the meaningful value from a field_values row based on its field type.
 *
 * @param row       - The field_values database row.
 * @param fieldType - The field type that dictates which column holds the value.
 * @returns The extracted value (string | number | boolean | Date | unknown | null).
 */
export function extractValue(row: FieldValue, fieldType: FieldType): unknown {
  switch (fieldType) {
    case "text":
    case "photo":
      return row.valueText;
    // Multi-select lives in `value_json`, single-select in `value_text`. A
    // field switched from multiple back to single still reads its stored
    // array here; the input coerces it, so the value stays visible instead of
    // silently disappearing.
    case "select":
      return row.valueJson ?? row.valueText;
    case "number":
      return row.valueNumber;
    case "boolean":
      return row.valueBoolean;
    case "date":
      return row.valueDate;
    default:
      return row.valueJson;
  }
}
