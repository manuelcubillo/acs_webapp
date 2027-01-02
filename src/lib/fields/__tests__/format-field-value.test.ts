import { describe, it, expect } from "vitest";
import { formatFieldValue } from "../format-field-value";

/** A stored date field: midnight UTC, exactly as the date input saves it. */
const DATE = new Date("2027-08-28");

describe("formatFieldValue", () => {
  describe("date", () => {
    it("writes a Date in Spanish, never the JavaScript default string", () => {
      expect(formatFieldValue(DATE, "date")).toBe("28 ago 2027");
    });

    it("writes the ISO string frozen in a holder snapshot the same way", () => {
      // `serializeValue` freezes dates with `toISOString()`, so this is what
      // every feed row holds.
      expect(formatFieldValue(DATE.toISOString(), "date")).toBe("28 ago 2027");
    });

    it.each([
      ["UTC midnight", "2027-08-28T00:00:00.000Z"],
      ["Madrid midnight in summer", "2027-08-27T22:00:00.000Z"],
    ])("keeps the day of a date stored at %s", (_name, iso) => {
      expect(formatFieldValue(iso, "date")).toBe("28 ago 2027");
      expect(formatFieldValue(new Date(iso), "date")).toBe("28 ago 2027");
    });

    it("keeps the day of a date stored at Madrid midnight in winter", () => {
      expect(formatFieldValue("2027-01-04T23:00:00.000Z", "date")).toBe("05 ene 2027");
    });

    it("returns an unparseable date as it is stored", () => {
      expect(formatFieldValue("sin fecha", "date")).toBe("sin fecha");
    });

    it("shows a dash for an invalid Date object", () => {
      expect(formatFieldValue(new Date("nope"), "date")).toBe("—");
    });

    it("leaves date-looking text alone in a text field", () => {
      expect(formatFieldValue("2027-08-28", "text")).toBe("2027-08-28");
    });
  });

  it.each(["text", "number", "boolean", "date", "select"])(
    "shows a dash for an empty %s",
    (fieldType) => {
      expect(formatFieldValue(null, fieldType)).toBe("—");
      expect(formatFieldValue(undefined, fieldType)).toBe("—");
    },
  );

  it("writes a boolean as Sí / No", () => {
    expect(formatFieldValue(true, "boolean")).toBe("Sí");
    expect(formatFieldValue(false, "boolean")).toBe("No");
  });

  it("writes a number with Spanish separators, zero included", () => {
    expect(formatFieldValue(12345.5, "number")).toBe("12.345,5");
    expect(formatFieldValue(0, "number")).toBe("0");
  });

  it("separates the options of a multi-select with comma and space", () => {
    expect(formatFieldValue(["Portal 1, bajo A", "Garaje"], "select")).toBe(
      "Portal 1, bajo A, Garaje",
    );
  });
});
