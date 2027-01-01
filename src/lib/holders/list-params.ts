/**
 * Holder list view state ↔ URL query string.
 *
 * `/holders` keeps its holder-type selection, code search, status filter, field
 * filters, view mode and page number in the URL rather than in React state
 * alone. Three things depend on that:
 *
 *   1. The page server-renders the *requested* result set, so arriving with
 *      filters costs one query, not one unfiltered query plus a client refetch.
 *   2. A filtered list is shareable and survives a reload.
 *   3. Leaving for a holder detail (or its edit page) and coming back restores
 *      the exact view — the row carries this query string along and the back
 *      link rebuilds it. See `return-origin.ts`.
 *
 * Same design as `src/lib/history/filter-params.ts`, sharing its readers; that
 * module's ADR (`2026-08-02-history-url-state-and-return.md`) has the reasoning.
 *
 * Deliberately dependency-free: imported by the server page AND by client
 * components, so it must not pull in anything `server-only`.
 */

import {
  parseFieldFilters,
  parsePage,
  parseUuidList,
  readParam,
  type RawParams,
} from "@/lib/navigation/query-codec";
import type { HolderSearchStatus, FieldFilter } from "@/lib/dal/types";

// ─── Query keys ───────────────────────────────────────────────────────────────

export const HOLDERS_PARAM = {
  HOLDER_TYPES:    "ct",
  SEARCH:        "q",
  STATUS:        "status",
  FIELD_FILTERS: "ff",
  VIEW:          "view",
  PAGE:          "page",
} as const;

/**
 * Pre-existing single-type deep link (`/holders?holderTypeId=…`), still honoured
 * when `ct` is absent so older links and bookmarks keep working. `ct` is what
 * gets written, because the type selector is a multi-select and one key that
 * cannot express two types would lose the selection on every reload.
 */
export const LEGACY_HOLDER_TYPE_PARAM = "holderTypeId";

/** Everything a holder list query may contain. Anything else is dropped. */
export const HOLDERS_PARAM_KEYS: readonly string[] = [
  ...Object.values(HOLDERS_PARAM),
  LEGACY_HOLDER_TYPE_PARAM,
];

// ─── View state ───────────────────────────────────────────────────────────────

/** The two list renderings. `HolderViewToggle` re-exports this as `ViewMode`. */
export type HolderListView = "table" | "profile";

/**
 * Rows per page, by view. The gallery's holders are much taller than a table row,
 * so it pages sooner. Defined here because the server page and `HolderList` must
 * agree — the offset the server renders has to be the one the client refetches.
 */
export const HOLDER_LIST_PAGE_SIZE: Record<HolderListView, number> = {
  table:   50,
  profile: 25,
};

/** The complete restorable state of the holder list. */
export interface HolderListViewState {
  /** Selected holder type ids. Empty means "Todos" — no type restriction. */
  holderTypeIds: string[];
  /** Partial match on holder code. */
  search: string;
  status: HolderSearchStatus;
  fieldFilters: FieldFilter[];
  view: HolderListView;
  /** 1-based page number. */
  page: number;
}

/** The untouched list: every default, so `buildHolderListQuery` emits nothing. */
export const DEFAULT_HOLDER_LIST_STATE: HolderListViewState = {
  holderTypeIds:  [],
  search:       "",
  status:       "all",
  fieldFilters: [],
  view:         "table",
  page:         1,
};

/**
 * Sanity cap on the searched code. `codeContains` is uncapped at the Server
 * Action boundary, but a holder code is `max(100)`, so nothing longer can match.
 */
const MAX_SEARCH_LENGTH = 100;

// ─── Reading ──────────────────────────────────────────────────────────────────

export type HolderListRawParams = RawParams;

function parseStatus(value: string | undefined): HolderSearchStatus {
  return value === "active" || value === "inactive" ? value : "all";
}

function parseView(value: string | undefined): HolderListView {
  return value === "profile" ? "profile" : "table";
}

/**
 * Read the holder list view state out of a query string.
 * Never throws — an unreadable value simply does not filter.
 */
export function parseHolderListParams(raw: HolderListRawParams): HolderListViewState {
  const holderTypeIds = parseUuidList(readParam(raw, HOLDERS_PARAM.HOLDER_TYPES));

  return {
    holderTypeIds:
      holderTypeIds.length > 0
        ? holderTypeIds
        : parseUuidList(readParam(raw, LEGACY_HOLDER_TYPE_PARAM)),
    search: (readParam(raw, HOLDERS_PARAM.SEARCH) ?? "")
      .trim()
      .slice(0, MAX_SEARCH_LENGTH),
    status: parseStatus(readParam(raw, HOLDERS_PARAM.STATUS)),
    fieldFilters: parseFieldFilters(readParam(raw, HOLDERS_PARAM.FIELD_FILTERS)),
    view: parseView(readParam(raw, HOLDERS_PARAM.VIEW)),
    page: parsePage(readParam(raw, HOLDERS_PARAM.PAGE)),
  };
}

// ─── Writing ──────────────────────────────────────────────────────────────────

/**
 * Serialize the view state. Defaults are omitted, so the untouched list stays
 * at a bare `/holders`.
 *
 * @returns A query string starting with `?`, or `""` when nothing is set.
 */
export function buildHolderListQuery(state: HolderListViewState): string {
  const params = new URLSearchParams();

  if (state.holderTypeIds.length > 0) {
    params.set(HOLDERS_PARAM.HOLDER_TYPES, state.holderTypeIds.join(","));
  }
  if (state.search) params.set(HOLDERS_PARAM.SEARCH, state.search);
  if (state.status !== "all") params.set(HOLDERS_PARAM.STATUS, state.status);
  if (state.fieldFilters.length > 0) {
    params.set(HOLDERS_PARAM.FIELD_FILTERS, JSON.stringify(state.fieldFilters));
  }
  if (state.view !== "table") params.set(HOLDERS_PARAM.VIEW, state.view);
  if (state.page > 1) params.set(HOLDERS_PARAM.PAGE, String(state.page));

  const query = params.toString();
  return query ? `?${query}` : "";
}

/**
 * Rebuild a holder list query received from somewhere else — in practice the `cq`
 * blob a holder detail or edit page carries so its back link can return to the
 * list the operator came from.
 *
 * Sanitizing is the round trip itself: parse validates and drops, build emits
 * only known keys. The result is therefore always a holder list query and can
 * never be an absolute URL, a path, or a foreign parameter, whatever arrives.
 */
export function sanitizeHolderListQuery(raw: string | null | undefined): string {
  if (!raw) return "";
  const stripped = raw.startsWith("?") ? raw.slice(1) : raw;
  return buildHolderListQuery(parseHolderListParams(new URLSearchParams(stripped)));
}

// ─── Pagination ───────────────────────────────────────────────────────────────

/**
 * The slice of results this view state asks for.
 *
 * Single definition on purpose: the server page and `HolderList` must request
 * identical windows, or returning to page 3 of the gallery would render the
 * table's page 3 and then correct itself on the first refetch.
 */
export function toPagination(state: HolderListViewState): {
  limit: number;
  offset: number;
} {
  const limit = HOLDER_LIST_PAGE_SIZE[state.view];
  return { limit, offset: (state.page - 1) * limit };
}
