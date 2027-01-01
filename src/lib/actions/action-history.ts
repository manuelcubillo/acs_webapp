/**
 * Server Actions — Action History
 *
 * Paginated full-history queries, field-level filter options, and CSV export.
 * All actions require OPERATOR+ access.
 */

"use server";

import { z } from "zod";
import { actionHandler, requireOperator, type ActionResult } from "@/lib/api";
import { excludeSystemFields } from "@/lib/fields/system";
import {
  getActionHistory,
  getActionHistoryForExport,
  getHistoryFilterOptions,
  getFilterableFieldDefinitions,
  getCommonFieldDefinitions,
  buildCsvFromEntries,
} from "@/lib/dal";
import type {
  ActionHistoryFilters,
  ActionHistoryEntry,
  HistoryFilterOptions,
  FilterableFieldDefinition,
  CommonFieldDefinition,
  PaginatedResult,
} from "@/lib/dal";

// ─── Zod schemas ──────────────────────────────────────────────────────────────

const FieldFilterOperatorSchema = z.enum([
  "contains",
  "starts_with",
  "equals_text",
  "eq",
  "gt",
  "lt",
  "gte",
  "lte",
  "between",
  "is_true",
  "is_false",
  "date_eq",
  "date_before",
  "date_after",
  "date_between",
]);

const FieldFilterSchema = z.object({
  fieldDefinitionIds: z.array(z.string().uuid()).min(1),
  operator: FieldFilterOperatorSchema,
  value: z.unknown(),
});

const ActionHistoryFiltersSchema = z.object({
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  // Every log_type: /history is the audit surface. The FEED still shows only
  // scans and actions — that whitelist lives in `getActivityFeed`.
  logTypes: z.array(z.enum(["scan", "action", "card_edit", "lifecycle", "credential"])).optional(),
  holderTypeIds: z.array(z.string().uuid()).optional(),
  actionDefinitionIds: z.array(z.string().uuid()).optional(),
  executedBy: z.string().optional(),
  holderCode: z.string().max(500).optional(),
  fieldFilters: z.array(FieldFilterSchema).optional(),
});

const PAGE_SIZE = 50;

// ─── Actions ──────────────────────────────────────────────────────────────────

/**
 * Fetch one page of action history with optional filters.
 * Page is 1-based; page size is fixed at 50.
 */
export async function getActionHistoryAction(
  rawFilters: unknown,
  page: number,
): Promise<ActionResult<PaginatedResult<ActionHistoryEntry>>> {
  return actionHandler(async () => {
    const { tenantId } = await requireOperator();
    const filters = ActionHistoryFiltersSchema.parse(rawFilters);
    return getActionHistory(tenantId, filters as ActionHistoryFilters, {
      page: Math.max(1, Math.floor(page)),
      pageSize: PAGE_SIZE,
    });
  });
}

/**
 * Export the currently filtered history as a CSV string.
 * Capped at 10,000 rows.
 *
 * Returns:
 *   - csv:           The CSV content as a string.
 *   - totalExported: Number of rows included.
 *   - capped:        True when the result was truncated at 10,000.
 */
export async function exportActionHistoryAction(
  rawFilters: unknown,
): Promise<ActionResult<{ csv: string; totalExported: number; capped: boolean }>> {
  return actionHandler(async () => {
    const { tenantId } = await requireOperator();
    const filters = ActionHistoryFiltersSchema.parse(rawFilters);
    const { entries, capped } = await getActionHistoryForExport(
      tenantId,
      filters as ActionHistoryFilters,
    );
    const csv = buildCsvFromEntries(entries);
    return { csv, totalExported: entries.length, capped };
  });
}

/**
 * Returns dropdown options for the history filter panel:
 * holder types, action definitions, and users for this tenant.
 */
export async function getHistoryFilterOptionsAction(): Promise<
  ActionResult<HistoryFilterOptions>
> {
  return actionHandler(async () => {
    const { tenantId } = await requireOperator();
    return getHistoryFilterOptions(tenantId);
  });
}

/**
 * Returns filterable field definitions for a holder type.
 * Photo fields are excluded. Used by HistoryFieldFilters when a holder type
 * is selected to populate the field filter builder.
 * @deprecated Prefer getCommonFieldDefinitionsAction for new code.
 */
export async function getFieldDefinitionsForFilterAction(
  holderTypeId: string,
): Promise<ActionResult<FilterableFieldDefinition[]>> {
  return actionHandler(async () => {
    const { tenantId } = await requireOperator();
    const parsed = z.string().uuid().parse(holderTypeId);
    return excludeSystemFields(
      await getFilterableFieldDefinitions(parsed, tenantId),
    );
  });
}

/**
 * Returns common field definitions across one or more holder types.
 * Photo fields are excluded. A field is "common" when it has the same
 * name + fieldType in ALL selected holder types.
 * Used by FieldFilterBuilder for multi-type field-level filtering.
 */
export async function getCommonFieldDefinitionsAction(
  holderTypeIds: string[],
): Promise<ActionResult<CommonFieldDefinition[]>> {
  return actionHandler(async () => {
    const { tenantId } = await requireOperator();
    const parsed = z.array(z.string().uuid()).min(1).parse(holderTypeIds);
    // Filtered at the boundary, not in the DAL: `getCommonFieldDefinitions` is
    // the unfiltered source of truth, and both consumers of THIS action
    // (HolderList's and HistoryFilters' field-filter builders) are user-facing
    // pickers. A system field is not something an operator filters on.
    return excludeSystemFields(
      await getCommonFieldDefinitions(parsed, tenantId),
    );
  });
}
