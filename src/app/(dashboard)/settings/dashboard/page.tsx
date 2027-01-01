/**
 * /settings/dashboard — Dashboard Settings
 *
 * Configure the operational dashboard: feed limit, entry type visibility,
 * and per-holder-type summary fields shown in each activity feed entry.
 *
 * Auth is enforced by the parent settings/layout.tsx (admin+).
 * Write actions inside DashboardSettingsView additionally require master
 * (enforced at the server action layer via requireMaster).
 *
 * The DashboardShell wrapper is provided by settings/layout.tsx — not here.
 */

import { redirect } from "next/navigation";
import {
  requireAdmin,
  AuthenticationError,
  AuthorizationError,
} from "@/lib/api";
import {
  getDashboardSettings,
  listHolderTypes,
  getHolderTypeById,
  getSummaryFieldsForHolderTypes,
  getActiveZoneFieldsForHolderTypes,
} from "@/lib/dal";
import { excludeSystemFields } from "@/lib/fields/system";
import DashboardSettingsView from "@/components/settings/dashboard/DashboardSettingsView";
import type {
  FieldDefinition,
  HolderTypeSummaryField,
  HolderTypeActiveZoneField,
} from "@/lib/dal";

export const dynamic = "force-dynamic";

export default async function DashboardSettingsPage() {
  // ── Auth ────────────────────────────────────────────────────────────────────
  let context;
  try {
    context = await requireAdmin();
  } catch (e) {
    if (e instanceof AuthenticationError) redirect("/login");
    if (e instanceof AuthorizationError) redirect("/dashboard");
    throw e;
  }

  const { tenantId } = context;

  // ── Data fetching (parallel where possible) ────────────────────────────────
  const [settings, holderTypes] = await Promise.all([
    getDashboardSettings(tenantId).catch(() => null),
    listHolderTypes(tenantId).catch(() => []),
  ]);

  const holderTypeIds = holderTypes.map((ct) => ct.id);

  // Fetch field definitions for each holder type (active fields only, sorted by position)
  const holderTypesWithFields = await Promise.all(
    holderTypes.map((ct) =>
      getHolderTypeById(ct.id, tenantId).catch(() => ({
        ...ct,
        fieldDefinitions: [] as FieldDefinition[],
      })),
    ),
  );

  // Feeds BOTH pickers on this page (feed summary fields and the ActiveHolderZone
  // grid). Neither is a place an operator should be able to surface a
  // server-provisioned field.
  const fieldsByHolderType: Record<string, FieldDefinition[]> = {};
  for (const ct of holderTypesWithFields) {
    fieldsByHolderType[ct.id] = excludeSystemFields(ct.fieldDefinitions);
  }

  // Fetch both per-holder-type configurations in parallel. They feed different
  // surfaces — the feed's inline summary and the ActiveHolderZone grid — and are
  // stored in separate tables on purpose. See ADR
  // 2026-08-04-active-card-summary-grid.md.
  const [summaryMap, activeZoneMap] = await Promise.all([
    getSummaryFieldsForHolderTypes(holderTypeIds, tenantId).catch(
      () => new Map<string, HolderTypeSummaryField[]>(),
    ),
    getActiveZoneFieldsForHolderTypes(holderTypeIds, tenantId).catch(
      () => new Map<string, HolderTypeActiveZoneField[]>(),
    ),
  ]);

  const summaryByHolderType: Record<string, HolderTypeSummaryField[]> = {};
  const activeZoneByHolderType: Record<string, HolderTypeActiveZoneField[]> = {};
  for (const ctId of holderTypeIds) {
    summaryByHolderType[ctId] = summaryMap.get(ctId) ?? [];
    activeZoneByHolderType[ctId] = activeZoneMap.get(ctId) ?? [];
  }

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <DashboardSettingsView
      settings={settings}
      holderTypes={holderTypes}
      fieldsByHolderType={fieldsByHolderType}
      summaryByHolderType={summaryByHolderType}
      activeZoneByHolderType={activeZoneByHolderType}
    />
  );
}
