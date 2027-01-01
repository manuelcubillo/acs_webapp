"use client";

/**
 * HolderList
 *
 * Client-side orchestrator for the /holders listing.
 * Manages: holder type multi-select toggle, code search, field-level filters,
 * status filter, pagination, and view mode.
 * Uses searchHoldersAction for all client-side data fetching.
 *
 * The whole view is one `HolderListViewState` value, mirrored into the URL after
 * every change (`history.replaceState` — no router navigation, the rows on
 * screen were just fetched). That is what makes the list shareable, reloadable,
 * and restorable when the operator opens a holder and comes back: the row links
 * carry the same query string, and the mount-time scroll offset is keyed by it.
 * See `src/lib/holders/list-params.ts`.
 */

import { useState, useEffect, useMemo, useCallback, useRef, useTransition } from "react";
import { Filter, X } from "lucide-react";

import HolderSearch from "./HolderSearch";
import HolderStatusFilter from "./HolderStatusFilter";
import HolderTableView from "./HolderTableView";
import HolderProfileView from "./HolderProfileView";
import HolderViewToggle, { type ViewMode } from "./HolderViewToggle";
import HolderColumnSelector from "./HolderColumnSelector";
import { mergeFieldColumns } from "./mergeFieldColumns";
import FieldFilterBuilder from "@/components/shared/FieldFilterBuilder";
import Pagination from "@/components/shared/Pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  buildHolderListQuery,
  toPagination,
  HOLDER_LIST_PAGE_SIZE,
  type HolderListViewState,
} from "@/lib/holders/list-params";
import { consumeHolderListScroll } from "@/lib/holders/scroll-restore";
import { restorePageScroll } from "@/lib/navigation/return-scroll";
import type {
  HolderWithFields,
  FieldDefinition,
  ScanMode,
  PaginatedResult,
  FieldFilter,
  CommonFieldDefinition,
  HolderSearchStatus,
} from "@/lib/dal/types";
import { searchHoldersAction } from "@/lib/actions/holders";
import { getCommonFieldDefinitionsAction } from "@/lib/actions/action-history";
import { useHolderColumns } from "@/hooks/useHolderColumns";

const TEXT = {
  PLACEHOLDER:    "Buscar por código…",
  BTN_FILTERS:    "Filtros",
  BTN_APPLY:      "Aplicar filtros",
  BTN_CLEAR:      "Limpiar",
  LOADING:        "Cargando…",
  EMPTY:          "Sin resultados",
  ITEM_SINGLE:    "titular",
  ITEM_PLURAL:    "titulares",
  ALL_TYPES:      "Todos",
  SECTION_TYPES:  "Tipo de titular",
} as const;

interface HolderListProps {
  initialData: PaginatedResult<HolderWithFields>;
  fields: FieldDefinition[];
  holderTypes: { id: string; name: string }[];
  initialHolderTypeId: string;
  /** View the server rendered — parsed from the URL, seeds every control. */
  initialState: HolderListViewState;
  scanMode: ScanMode;
  summaryFieldIds?: string[];
}

export default function HolderList({
  initialData,
  fields,
  holderTypes,
  initialHolderTypeId,
  initialState,
  scanMode,
  summaryFieldIds = [],
}: HolderListProps) {
  const [state, setState] = useState<HolderListViewState>(initialState);
  // `state.search` is not destructured: the search box owns its own input value
  // (seeded once from `initialState`) and only reports committed searches back.
  const {
    holderTypeIds: selectedTypeIds,
    status: statusFilter,
    fieldFilters,
    view,
    page: currentPage,
  } = state;

  const allTypeIds = useMemo(() => holderTypes.map((ct) => ct.id), [holderTypes]);
  const effectiveTypeIds = selectedTypeIds.length > 0 ? selectedTypeIds : allTypeIds;

  const { columns: mergedFields, fieldIdToColumnId } = useMemo(
    () => mergeFieldColumns(fields),
    [fields],
  );
  const mergedSummaryFieldIds = useMemo(() => {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const id of summaryFieldIds) {
      const columnId = fieldIdToColumnId.get(id) ?? id;
      if (!seen.has(columnId)) {
        seen.add(columnId);
        result.push(columnId);
      }
    }
    return result;
  }, [summaryFieldIds, fieldIdToColumnId]);

  const fieldIds = mergedFields.map((f) => f.id);
  const { visibleColumns, toggleColumn, resetColumns } = useHolderColumns(initialHolderTypeId, fieldIds);

  const [entries, setEntries] = useState<HolderWithFields[]>(initialData.data);
  const [total, setTotal] = useState(initialData.total);
  const [isPending, startTransition] = useTransition();

  // Draft filters — the builder's working copy, applied to the view (and so to
  // the URL) only on "Aplicar filtros".
  const [pendingFieldFilters, setPendingFieldFilters] = useState<FieldFilter[]>(
    initialState.fieldFilters,
  );
  const [filterFields, setFilterFields] = useState<CommonFieldDefinition[]>([]);
  // Open the panel when arriving with filters, so a restored view shows what it
  // is filtered by rather than just a count on a collapsed button. The holder-type
  // selection counts too — it lives in the panel — but only when there is more
  // than one type: a single-type tenant following the legacy `?holderTypeId=` deep
  // link would otherwise get the panel opened for a section it never renders.
  const [showFilters, setShowFilters] = useState(
    initialState.fieldFilters.length > 0 ||
      (holderTypes.length > 1 && initialState.holderTypeIds.length > 0),
  );

  const pageSize = HOLDER_LIST_PAGE_SIZE[view];
  const viewQuery = useMemo(() => buildHolderListQuery(state), [state]);

  // Filterable fields common to the selected types. This only refreshes the
  // builder's field list — it must not touch the filters themselves, which on
  // the first run are the ones restored from the URL. A holder-type change clears
  // them in its own handler, where a filter may no longer apply.
  useEffect(() => {
    let cancelled = false;
    getCommonFieldDefinitionsAction(effectiveTypeIds).then((result) => {
      if (!cancelled && result.success) setFilterFields(result.data);
    });
    return () => { cancelled = true; };
  }, [effectiveTypeIds.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  // Restore the offset a holder link stored on its way out. Runs once, on mount:
  // the entry is keyed by the query the operator left under, so a plain visit —
  // or a return to a view whose filters changed meanwhile — finds nothing and
  // opens at the top. Read from a ref so filtering afterwards never re-runs it.
  const mountQuery = useRef(viewQuery);
  // Held in a ref because the read is destructive: in development React mounts
  // effects twice, and a plain `consume` in the effect body would hand the
  // offset to a run that is immediately cleaned up, leaving the second run
  // nothing to restore.
  const pendingOffset = useRef<number | null | undefined>(undefined);
  useEffect(() => {
    if (pendingOffset.current === undefined) {
      pendingOffset.current = consumeHolderListScroll(mountQuery.current);
    }
    const offset = pendingOffset.current;
    if (offset === null) return;
    return restorePageScroll(offset);
  }, []);

  const fetchHolders = useCallback(
    (next: HolderListViewState) => {
      const typeIds = next.holderTypeIds.length > 0 ? next.holderTypeIds : allTypeIds;
      const { limit, offset } = toPagination(next);
      startTransition(async () => {
        const result = await searchHoldersAction({
          holderTypeIds: typeIds,
          codeContains: next.search || undefined,
          filters: next.fieldFilters.length > 0 ? next.fieldFilters : undefined,
          status: next.status,
          limit,
          offset,
        });
        if (result.success) {
          setEntries(result.data.data);
          setTotal(result.data.total);
        }
      });
    },
    [allTypeIds],
  );

  /**
   * Apply a new view: render it, publish it to the URL, fetch it. Every control
   * goes through here so the three can never disagree.
   */
  const commit = useCallback(
    (next: HolderListViewState) => {
      setState(next);
      if (typeof window !== "undefined") {
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}${buildHolderListQuery(next)}`,
        );
      }
      fetchHolders(next);
    },
    [fetchHolders],
  );

  // A holder-type change also drops the field filters: the builder offers only
  // fields common to the selected types, so a filter on a field the new
  // selection does not share would silently match nothing.
  const commitTypeSelection = (holderTypeIds: string[]) => {
    setPendingFieldFilters([]);
    commit({ ...state, holderTypeIds, fieldFilters: [], page: 1 });
  };

  const handleTypeToggle = (typeId: string) =>
    commitTypeSelection(
      selectedTypeIds.includes(typeId)
        ? selectedTypeIds.filter((id) => id !== typeId)
        : [...selectedTypeIds, typeId],
    );

  const handleSelectAll = () => commitTypeSelection([]);

  const handleSearch = (q: string) => commit({ ...state, search: q, page: 1 });

  const handleStatusChange = (next: HolderSearchStatus) =>
    commit({ ...state, status: next, page: 1 });

  const handleApplyFilters = () =>
    commit({ ...state, fieldFilters: pendingFieldFilters, page: 1 });

  const handleClearFilters = () => {
    setPendingFieldFilters([]);
    commit({ ...state, fieldFilters: [], page: 1 });
  };

  const handlePageChange = (page: number) => commit({ ...state, page });

  const handleViewChange = (next: ViewMode) =>
    commit({ ...state, view: next, page: 1 });

  const isMultiType = holderTypes.length > 1;
  // The two sections of the filter panel. Either one on its own is enough to
  // offer the panel: with the holder types inside it, gating on the field filters
  // alone would strand a tenant whose types share no filterable field.
  const hasTypeSection = isMultiType;
  const hasFieldSection = filterFields.length > 0;
  const hasFilterPanel = hasTypeSection || hasFieldSection;
  // A narrowed type selection is one active filter, whichever types it holds —
  // otherwise a collapsed panel hides that the list is filtered at all.
  const activeFilterCount =
    fieldFilters.length + (hasTypeSection && selectedTypeIds.length > 0 ? 1 : 0);
  const pendingFilterCount = pendingFieldFilters.length;
  const filterButtonActive = showFilters || activeFilterCount > 0;

  return (
    <div className="flex flex-col gap-3.5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="min-w-[240px] flex-1">
          <HolderSearch
            scanMode={scanMode}
            defaultValue={initialState.search}
            placeholder={TEXT.PLACEHOLDER}
            onSearch={handleSearch}
          />
        </div>

        <HolderStatusFilter value={statusFilter} onChange={handleStatusChange} />

        {hasFilterPanel && (
          <Button
            type="button"
            variant={filterButtonActive ? "default" : "outline"}
            onClick={() => setShowFilters((v) => !v)}
            className="gap-1.5"
          >
            <Filter className="size-3.5" strokeWidth={2} />
            {TEXT.BTN_FILTERS}
            {activeFilterCount > 0 && (
              <Badge variant="outline" className="ml-0.5 h-5 min-w-5 px-1.5 text-[11px] font-bold">
                {activeFilterCount}
              </Badge>
            )}
          </Button>
        )}

        <HolderViewToggle view={view} onChange={handleViewChange} />

        {view === "table" && (
          <HolderColumnSelector
            fields={mergedFields}
            visibleColumns={visibleColumns}
            onToggle={toggleColumn}
            onReset={resetColumns}
          />
        )}
      </div>

      {/* Filter panel — holder types first, then the field-level filters */}
      {showFilters && hasFilterPanel && (
        <div className="rounded-xl border border-border bg-card p-4">
          {/* Holder type multi-select toggle. Applies on click, unlike the field
              filters below, which are a draft until "Aplicar filtros". */}
          {hasTypeSection && (
            <div>
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {TEXT.SECTION_TYPES}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={handleSelectAll}
                  aria-pressed={selectedTypeIds.length === 0}
                  className={cn(
                    "inline-flex items-center whitespace-nowrap rounded-full border-[1.5px] px-3.5 py-1 text-sm transition-colors",
                    selectedTypeIds.length === 0
                      ? "border-primary bg-accent font-bold text-accent-foreground"
                      : "border-border bg-card font-medium text-foreground hover:bg-muted",
                  )}
                >
                  {TEXT.ALL_TYPES}
                </button>
                {holderTypes.map((ct) => {
                  const selected = selectedTypeIds.includes(ct.id);
                  return (
                    <button
                      key={ct.id}
                      type="button"
                      onClick={() => handleTypeToggle(ct.id)}
                      aria-pressed={selected}
                      className={cn(
                        "inline-flex items-center whitespace-nowrap rounded-full border-[1.5px] px-3.5 py-1 text-sm transition-colors",
                        selected
                          ? "border-primary bg-accent font-bold text-accent-foreground"
                          : "border-border bg-card font-medium text-foreground hover:bg-muted",
                      )}
                    >
                      {ct.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Renders null when the selected types share no filterable field. */}
          <FieldFilterBuilder
            fields={filterFields}
            filters={pendingFieldFilters}
            onFiltersChange={setPendingFieldFilters}
          />

          {hasFieldSection && (
            <div className="mt-3 flex gap-2">
              <Button
                type="button"
                onClick={handleApplyFilters}
                disabled={isPending}
              >
                {TEXT.BTN_APPLY}
              </Button>
              {pendingFilterCount > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleClearFilters}
                  disabled={isPending}
                >
                  <X />
                  {TEXT.BTN_CLEAR}
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Result count */}
      <p className="text-xs text-muted-foreground">
        {isPending
          ? TEXT.LOADING
          : total === 0
            ? TEXT.EMPTY
            : `${total.toLocaleString("es-ES")} ${total === 1 ? TEXT.ITEM_SINGLE : TEXT.ITEM_PLURAL}`}
      </p>

      {view === "table" ? (
        <HolderTableView
          holders={entries}
          fields={mergedFields}
          visibleColumns={visibleColumns}
          fieldIdToColumnId={fieldIdToColumnId}
          viewQuery={viewQuery}
        />
      ) : (
        <HolderProfileView
          holders={entries}
          fields={mergedFields}
          summaryFieldIds={mergedSummaryFieldIds}
          fieldIdToColumnId={fieldIdToColumnId}
          viewQuery={viewQuery}
        />
      )}

      <Pagination
        currentPage={currentPage}
        totalItems={total}
        pageSize={pageSize}
        onPageChange={handlePageChange}
        isLoading={isPending}
        itemLabel={TEXT.ITEM_PLURAL}
      />
    </div>
  );
}
