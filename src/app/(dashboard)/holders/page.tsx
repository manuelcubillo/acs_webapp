/**
 * /holders — Titulares List
 *
 * Shows all holders for the selected holder type with search + scan support.
 * Accessible to: operator | admin | master
 */

import { redirect } from "next/navigation";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireOperator, getCurrentUserProfile, AuthenticationError, AuthorizationError } from "@/lib/api";
import {
  listHolderTypes,
  getFieldDefinitionsByHolderType,
  getTenantById,
  searchHolders,
  getSummaryFieldsForHolderTypes,
} from "@/lib/dal";
import { stripHolderListPhotoKeys } from "@/lib/dal/photo-urls";
import {
  parseHolderListParams,
  toPagination,
  type HolderListRawParams,
} from "@/lib/holders/list-params";
import { excludeSystemFields } from "@/lib/fields/system";
import DashboardShell from "@/components/layout/DashboardShell";
import HolderList from "@/components/holders/HolderList";
import FlashMessage from "@/components/shared/FlashMessage";
import { Button } from "@/components/ui/button";
import type {
  FieldDefinition,
  PaginatedResult,
  HolderWithFields,
} from "@/lib/dal/types";

export const dynamic = "force-dynamic";

const TEXT = {
  TITLE:          "Titulares",
  ITEM_SINGLE:    "titular",
  ITEM_PLURAL:    "titulares",
  BTN_NEW:        "Nuevo titular",
  NO_HOLDER_TYPES:  "No hay tipos de titular configurados.",
  BTN_CREATE_TYPE: "Crear tipo de titular",
} as const;

/** Flash codes surfaced after a lifecycle redirect (see FlashMessage). */
const FLASH_MESSAGES: Record<string, string> = {
  "holder-archived": "Titular archivado. Se ha movido a la papelera.",
};

interface HoldersPageProps {
  /**
   * The whole list view — holder types, search, status, field filters, view mode
   * and page — is read from here, so the first render is already the requested
   * result set. See `src/lib/holders/list-params.ts`. `flash` is separate: it is
   * a one-shot message, not view state, and `FlashMessage` strips it.
   */
  searchParams: Promise<HolderListRawParams & { flash?: string }>;
}

export default async function HoldersPage({ searchParams }: HoldersPageProps) {
  // ── Auth ──────────────────────────────────────────────────────────────────
  let context;
  try {
    context = await requireOperator();
  } catch (e) {
    if (e instanceof AuthenticationError) redirect("/login");
    if (e instanceof AuthorizationError) redirect("/login");
    throw e;
  }

  const { tenantId, role } = context;
  const isAdmin = role === "admin" || role === "master";

  // ── Params ────────────────────────────────────────────────────────────────
  const rawParams = await searchParams;
  const viewState = parseHolderListParams(rawParams);
  const flashMessage = rawParams.flash
    ? FLASH_MESSAGES[rawParams.flash]
    : undefined;

  // ── Data ──────────────────────────────────────────────────────────────────
  const [holderTypes, tenant, userProfile] = await Promise.all([
    listHolderTypes(tenantId).catch(() => []),
    getTenantById(tenantId).catch(() => null),
    getCurrentUserProfile(),
  ]);

  const scanMode = tenant?.scanMode ?? "both";

  // Explicit URL selection (deep link, or a restored view) vs. the default
  // "All". Ids that no longer belong to this tenant are dropped rather than
  // searched — the type filter is a tenant-scoped whitelist, not free input.
  const selectedTypeIds = viewState.holderTypeIds.filter((id) =>
    holderTypes.some((ct) => ct.id === id),
  );
  // Reference holder type for the "new holder" link — falls back to the first type.
  const activeHolderType =
    holderTypes.find((ct) => ct.id === selectedTypeIds[0]) ?? holderTypes[0] ?? null;
  // Column-visibility storage key: distinct from any single type's id so the
  // merged "all types" field set never collides with a single-type view.
  const columnsStorageKey =
    selectedTypeIds.length === 1 ? selectedTypeIds[0] : "all";

  let fieldDefs: FieldDefinition[] = [];
  let initialData: PaginatedResult<HolderWithFields> = { data: [], total: 0, limit: 50, offset: 0 };
  let summaryFieldIds: string[] = [];

  if (activeHolderType) {
    try {
      const searchTypeIds =
        selectedTypeIds.length > 0
          ? selectedTypeIds
          : holderTypes.map((ct) => ct.id);
      // Field defs are fetched per searched type and merged — a holder belongs to
      // exactly one type, so scoping the schema to a single "reference" type
      // (e.g. only the first one) would leave every other type's holders with no
      // matching field_definition_id and render as empty dashes.
      const [fieldDefsByType, summaryFieldsByType, searchResult] = await Promise.all([
        Promise.all(searchTypeIds.map((id) => getFieldDefinitionsByHolderType(id, tenantId))),
        getSummaryFieldsForHolderTypes(searchTypeIds, tenantId).catch(() => new Map()),
        searchHolders(
          searchTypeIds,
          tenantId,
          {
            codeContains: viewState.search || undefined,
            status: viewState.status,
            filters:
              viewState.fieldFilters.length > 0
                ? viewState.fieldFilters
                : undefined,
          },
          toPagination(viewState),
        ),
      ]);
      // Drives the table/profile columns and the column picker — a
      // configuration surface, so system fields are dropped here rather than
      // in the DAL read the scan pipeline also uses.
      fieldDefs = excludeSystemFields(fieldDefsByType.flat());
      summaryFieldIds = [...summaryFieldsByType.values()]
        .flat()
        .map((sf) => sf.fieldDefinitionId);
      // The list renders photos through the stable route, not a signed URL, so
      // the keys are redacted rather than signed — nothing here would consume a
      // signature, and HolderList's client-side refetches carry none either.
      initialData = {
        ...searchResult,
        data: stripHolderListPhotoKeys(searchResult.data),
      };
    } catch {
      // Non-fatal — show empty state.
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <DashboardShell
      title={TEXT.TITLE}
      role={role}
      userName={userProfile.name ?? undefined}
      userAvatarUrl={userProfile.avatarUrl}
    >
      {/* One-shot confirmation after a lifecycle redirect. */}
      <FlashMessage message={flashMessage} />

      {/* Page header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-extrabold text-foreground">
            {TEXT.TITLE}
          </h1>
          {activeHolderType && (
            <p className="mt-1 text-sm text-muted-foreground">
              {initialData.total}{" "}
              {initialData.total !== 1 ? TEXT.ITEM_PLURAL : TEXT.ITEM_SINGLE}
              {selectedTypeIds.length === 1 && <> · {activeHolderType.name}</>}
            </p>
          )}
        </div>

        {/* The scan shortcut lives in the list toolbar (see HolderSearch). */}
        <div className="flex gap-2">
          {isAdmin && activeHolderType && (
            <Button asChild size="sm">
              <Link
                href={
                  holderTypes.length > 1
                    ? "/holders/new"
                    : `/holders/new?holderTypeId=${activeHolderType.id}`
                }
              >
                <Plus className="size-4" strokeWidth={2} />
                {TEXT.BTN_NEW}
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* No holder types */}
      {holderTypes.length === 0 && (
        <div className="px-6 py-16 text-center text-muted-foreground">
          <p className="mb-3">{TEXT.NO_HOLDER_TYPES}</p>
          {role === "master" && (
            <Button asChild>
              <Link href="/holder-types/new">{TEXT.BTN_CREATE_TYPE}</Link>
            </Button>
          )}
        </div>
      )}

      {/* Holder list — holder type multi-select is managed inside HolderList */}
      {activeHolderType && (
        <HolderList
          initialData={initialData}
          fields={fieldDefs}
          holderTypes={holderTypes}
          initialHolderTypeId={columnsStorageKey}
          initialState={{ ...viewState, holderTypeIds: selectedTypeIds }}
          scanMode={scanMode}
          summaryFieldIds={summaryFieldIds}
        />
      )}
    </DashboardShell>
  );
}
