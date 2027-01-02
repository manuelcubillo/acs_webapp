/**
 * Field dates in `/history`: the Detail and Resumen columns, and the CSV.
 *
 * Snapshots freeze a date as an ISO string, so these surfaces see text, not a
 * `Date`. All three must print it the way the dashboard does.
 */

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect, vi } from "vitest";

// The table row navigates on click and the CSV builder shares a module with the
// queries; neither a router nor a database is needed to format a value.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("@/lib/db", () => ({ db: {} }));

import HistoryTableRow from "@/components/history/HistoryTableRow";
import { buildCsvFromEntries } from "@/lib/dal/action-history";
import type { ActionHistoryEntry } from "@/lib/dal";
import type { SnapshotFieldChange } from "@/lib/snapshots/diff";
import { formatChange } from "../detail-format";

/** The two midnights found in stored snapshots: written in Madrid and in UTC. */
const BEFORE = "2027-08-27T22:00:00.000Z";
const AFTER = "2027-10-15T00:00:00.000Z";

const change: SnapshotFieldChange = {
  fieldDefinitionId: "field-expiry",
  label: "Caducidad",
  type: "date",
  isSystem: false,
  before: BEFORE,
  after: AFTER,
};

/** A manual edit that changed the date, which is also a summary field. */
const entry = {
  id: "log-1",
  logType: "card_edit",
  holderCode: "1001",
  holderTypeName: "Residente",
  holderUpdatedAt: new Date(AFTER),
  executedAt: new Date("2027-01-02T10:00:00.000Z"),
  metadata: null,
  hasSnapshot: true,
  snapshotCreated: true,
  snapshotChanges: [change],
  summaryFields: [
    { fieldDefinitionId: "field-expiry", label: "Caducidad", fieldType: "date", value: AFTER },
  ],
} as unknown as ActionHistoryEntry;

const DETAIL = "Caducidad: 28 ago 2027 → 15 oct 2027";

describe("field dates in the history", () => {
  it("writes both sides of a change in Spanish", () => {
    expect(formatChange(change)).toBe(DETAIL);
  });

  it("writes an em dash for the side that had no date", () => {
    expect(formatChange({ ...change, before: null })).toBe("Caducidad: — → 15 oct 2027");
  });

  it("reads in Spanish in the Resumen and Detalle columns", () => {
    const html = renderToStaticMarkup(
      createElement(
        "table",
        null,
        createElement(
          "tbody",
          null,
          createElement(HistoryTableRow, { entry, isOdd: false, viewQuery: "" }),
        ),
      ),
    );
    expect(html).toContain(">15 oct 2027<");
    expect(html).toContain(DETAIL);
    expect(html).not.toContain(AFTER);
  });

  it("reads in Spanish in the CSV, in the summary column and in Details", () => {
    const row = buildCsvFromEntries([entry]).split("\n")[1];
    expect(row).toContain(",15 oct 2027,");
    expect(row).toContain(DETAIL);
    expect(row).not.toContain(AFTER);
  });
});

describe("the other types in Detail keep their text", () => {
  const text = (type: SnapshotFieldChange["type"], before: unknown, after: unknown) =>
    formatChange({ ...change, label: "X", type, before, after } as SnapshotFieldChange);

  it.each([
    ["text", "", "Ana", "X: — → Ana"],
    ["number", 10, 25, "X: 10 → 25"],
    ["boolean", false, true, "X: No → Sí"],
    ["select", [], ["A", "B"], "X: — → A, B"],
  ] as const)("%s", (type, before, after, expected) => {
    expect(text(type, before, after)).toBe(expected);
  });
});
