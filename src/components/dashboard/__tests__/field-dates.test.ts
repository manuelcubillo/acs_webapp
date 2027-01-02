/**
 * Date fields on the two dashboard surfaces, rendered to HTML.
 *
 * Covers the wiring rather than the formatter (see `format-field-value.test.ts`):
 * the panel receives a live `Date`, while a feed row receives the ISO string
 * frozen in the holder snapshot. Both must read the same.
 */

import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";

import ActiveHolderZone from "../ActiveHolderZone";
import ActivityFeedEntryRow from "../ActivityFeedEntryRow";

const FIELD_ID = "field-expiry";
const LABEL = "Caducidad";
const DATE = new Date("2027-08-28");
const EXPECTED = "28 ago 2027";

type ZoneProps = ComponentProps<typeof ActiveHolderZone>;
type FeedEntry = ComponentProps<typeof ActivityFeedEntryRow>["entry"];

/** Render the panel for a holder whose only field is the date. */
function renderPanel(summaryLayout: ZoneProps["summaryLayout"]): string {
  // Only what the panel reads; the rest of the holder row is irrelevant here.
  const activeHolder = {
    code: "1001",
    status: "active",
    updatedAt: DATE,
    fields: [
      { fieldDefinitionId: FIELD_ID, label: LABEL, fieldType: "date", value: DATE },
    ],
  } as unknown as ZoneProps["activeHolder"];

  return renderToStaticMarkup(
    createElement(ActiveHolderZone, {
      activeHolder,
      summaryLayout,
      autoActions: [],
      stoppedByValidation: false,
      stoppedAtAction: null,
      manualActions: [],
      presenceActionDefinitionId: null,
      toggleStates: {},
      hasBlockingErrors: false,
      allowOverrideOnError: false,
      finalValidationResult: null,
      lifecycleGate: null,
      credentialGate: null,
      onManualAction: () => {},
      isExecutingActionId: null,
      actionError: null,
    }),
  );
}

describe("date fields on the dashboard", () => {
  it("reads in Spanish in the panel without a configured grid", () => {
    expect(renderPanel([])).toContain(`>${EXPECTED}<`);
  });

  it("reads in Spanish in the panel with a configured grid", () => {
    const layout = [
      { fieldDefinitionId: FIELD_ID, label: LABEL, fieldType: "date", position: 0, rowSpan: 1 },
    ] as unknown as ZoneProps["summaryLayout"];
    expect(renderPanel(layout)).toContain(`>${EXPECTED}<`);
  });

  it("reads in Spanish in a feed row built from a snapshot", () => {
    const entry = {
      id: "log-1",
      logType: "scan",
      holderCode: "1001",
      executedAt: DATE,
      summaryFields: [
        { fieldDefinitionId: FIELD_ID, label: LABEL, fieldType: "date", value: DATE.toISOString() },
      ],
    } as unknown as FeedEntry;

    const html = renderToStaticMarkup(createElement(ActivityFeedEntryRow, { entry }));
    expect(html).toContain(EXPECTED);
    expect(html).not.toContain(DATE.toISOString());
  });
});
