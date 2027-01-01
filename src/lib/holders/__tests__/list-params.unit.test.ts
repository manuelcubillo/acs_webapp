/**
 * Holder list-params tests
 *
 * Pure unit tests — no DB, no DOM.
 * Covers:
 *  1. Round trip: build → parse returns the state that went in.
 *  2. Defensive parsing of hostile / malformed query strings.
 *  3. `sanitizeHolderListQuery` as the whitelist for the `cq` return blob.
 *  4. `toPagination` — the window the server page and HolderList must agree on.
 */

import { describe, it, expect } from "vitest";
import {
  parseHolderListParams,
  buildHolderListQuery,
  sanitizeHolderListQuery,
  toPagination,
  HOLDER_LIST_PAGE_SIZE,
  DEFAULT_HOLDER_LIST_STATE,
  type HolderListViewState,
} from "../list-params";

const TYPE_A = "11111111-1111-4111-8111-111111111111";
const TYPE_B = "22222222-2222-4222-8222-222222222222";
const FIELD_ID = "33333333-3333-4333-8333-333333333333";

/** parse(build(state)) — the round trip both directions of the feature rely on. */
function roundTrip(state: HolderListViewState): HolderListViewState {
  const query = buildHolderListQuery(state);
  return parseHolderListParams(new URLSearchParams(query.replace(/^\?/, "")));
}

describe("buildHolderListQuery / parseHolderListParams", () => {
  it("returns an empty query for the default view", () => {
    expect(buildHolderListQuery(DEFAULT_HOLDER_LIST_STATE)).toBe("");
  });

  it("parses an empty query as the default view", () => {
    expect(parseHolderListParams({})).toEqual(DEFAULT_HOLDER_LIST_STATE);
  });

  it("round-trips every dimension", () => {
    const state: HolderListViewState = {
      holderTypeIds: [TYPE_A, TYPE_B],
      search: "4408",
      status: "inactive",
      fieldFilters: [
        { fieldDefinitionIds: [FIELD_ID], operator: "contains", value: "MARIO" },
      ],
      view: "profile",
      page: 3,
    };
    expect(roundTrip(state)).toEqual(state);
  });

  it("round-trips a range field filter", () => {
    const state: HolderListViewState = {
      ...DEFAULT_HOLDER_LIST_STATE,
      fieldFilters: [
        {
          fieldDefinitionIds: [FIELD_ID],
          operator: "between",
          value: { min: 1, max: 10 },
        },
      ],
    };
    expect(roundTrip(state)).toEqual(state);
  });

  it("omits defaults so an untouched list stays at a bare /holders", () => {
    const query = buildHolderListQuery({
      ...DEFAULT_HOLDER_LIST_STATE,
      search: "A1",
    });
    expect(query).toBe("?q=A1");
  });

  it("reads a repeated param as its first value", () => {
    const state = parseHolderListParams(new URLSearchParams(`ct=${TYPE_A}&ct=${TYPE_B}`));
    expect(state.holderTypeIds).toEqual([TYPE_A]);
  });

  it("honours the legacy single-type deep link when ct is absent", () => {
    expect(parseHolderListParams({ holderTypeId: TYPE_A }).holderTypeIds).toEqual([TYPE_A]);
  });

  it("prefers ct over the legacy param when both are present", () => {
    expect(
      parseHolderListParams({ ct: TYPE_B, holderTypeId: TYPE_A }).holderTypeIds,
    ).toEqual([TYPE_B]);
  });
});

describe("parseHolderListParams — defensive", () => {
  it("drops holder type ids that are not UUIDs", () => {
    const state = parseHolderListParams({ ct: `${TYPE_A},not-a-uuid,,${TYPE_B}` });
    expect(state.holderTypeIds).toEqual([TYPE_A, TYPE_B]);
  });

  it("falls back to 'all' for an unknown status", () => {
    expect(parseHolderListParams({ status: "archived" }).status).toBe("all");
    expect(parseHolderListParams({ status: "'; DROP TABLE" }).status).toBe("all");
  });

  it("falls back to the table for an unknown view", () => {
    expect(parseHolderListParams({ view: "kanban" }).view).toBe("table");
  });

  it("clamps the page to 1 or more", () => {
    expect(parseHolderListParams({ page: "0" }).page).toBe(1);
    expect(parseHolderListParams({ page: "-4" }).page).toBe(1);
    expect(parseHolderListParams({ page: "abc" }).page).toBe(1);
    expect(parseHolderListParams({ page: "2.7" }).page).toBe(2);
  });

  it("drops field filters that are not usable JSON", () => {
    expect(parseHolderListParams({ ff: "{not json" }).fieldFilters).toEqual([]);
    expect(parseHolderListParams({ ff: '{"a":1}' }).fieldFilters).toEqual([]);
    expect(parseHolderListParams({ ff: "[1,2,3]" }).fieldFilters).toEqual([]);
  });

  it("drops a field filter with an unknown operator or no valid field id", () => {
    const hostile = JSON.stringify([
      { fieldDefinitionIds: [FIELD_ID], operator: "DROP", value: 1 },
      { fieldDefinitionIds: ["nope"], operator: "contains", value: 1 },
      { fieldDefinitionIds: [FIELD_ID], operator: "contains", value: "keep" },
    ]);
    expect(parseHolderListParams({ ff: hostile }).fieldFilters).toEqual([
      { fieldDefinitionIds: [FIELD_ID], operator: "contains", value: "keep" },
    ]);
  });

  it("trims and caps the search term", () => {
    expect(parseHolderListParams({ q: "  A1  " }).search).toBe("A1");
    expect(parseHolderListParams({ q: "x".repeat(500) }).search).toHaveLength(100);
  });
});

describe("sanitizeHolderListQuery", () => {
  it("returns an empty string for nothing to restore", () => {
    expect(sanitizeHolderListQuery(undefined)).toBe("");
    expect(sanitizeHolderListQuery("")).toBe("");
    expect(sanitizeHolderListQuery("?")).toBe("");
  });

  it("accepts the query with or without its leading ?", () => {
    expect(sanitizeHolderListQuery("?q=A1")).toBe("?q=A1");
    expect(sanitizeHolderListQuery("q=A1")).toBe("?q=A1");
  });

  it("strips parameters that are not holder list state", () => {
    expect(sanitizeHolderListQuery("?q=A1&flash=holder-archived&redirect=/admin")).toBe(
      "?q=A1",
    );
  });

  it("cannot be turned into a path or an absolute URL", () => {
    // Whatever arrives, the caller appends the result to "/holders".
    expect(sanitizeHolderListQuery("https://evil.example/steal")).toBe("");
    expect(sanitizeHolderListQuery("../../etc/passwd")).toBe("");
    expect(sanitizeHolderListQuery("?q=A1#/../admin")).toBe("?q=A1%23%2F..%2Fadmin");
  });
});

describe("toPagination", () => {
  it("pages the table 50 at a time", () => {
    expect(toPagination({ ...DEFAULT_HOLDER_LIST_STATE, page: 3 })).toEqual({
      limit: 50,
      offset: 100,
    });
  });

  it("pages the gallery sooner, its holders being taller", () => {
    expect(HOLDER_LIST_PAGE_SIZE.profile).toBeLessThan(HOLDER_LIST_PAGE_SIZE.table);
    expect(
      toPagination({ ...DEFAULT_HOLDER_LIST_STATE, view: "profile", page: 2 }),
    ).toEqual({ limit: 25, offset: 25 });
  });

  it("starts at offset 0", () => {
    expect(toPagination(DEFAULT_HOLDER_LIST_STATE).offset).toBe(0);
  });
});
