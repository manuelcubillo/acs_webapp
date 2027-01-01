"use client";

/**
 * DashboardSettingsView
 *
 * Top-level layout for the /settings/dashboard page.
 * Wraps content in a SettingsSection and renders all settings cards:
 *   1. ActiveHolderFieldsSection — per-holder-type 3×3 grid for the "last scanned
 *      holder" panel. First because it configures the dashboard's focal surface.
 *   2. FeedSettingsSection     — feed limit + entry type toggles
 *   3. SummaryFieldsSection    — per-holder-type field selection for feed entries
 *
 * Sections 1 and 3 look similar but configure different surfaces and are stored
 * in different tables — see ADR 2026-08-04-active-card-summary-grid.md.
 */

import SettingsSection from "@/components/settings/SettingsSection";
import ActiveHolderFieldsSection from "./ActiveHolderFieldsSection";
import FeedSettingsSection from "./FeedSettingsSection";
import SummaryFieldsSection from "./SummaryFieldsSection";
import type {
  DashboardSettings,
  HolderType,
  FieldDefinition,
  HolderTypeSummaryField,
  HolderTypeActiveZoneField,
} from "@/lib/dal";

interface DashboardSettingsViewProps {
  settings: DashboardSettings | null;
  holderTypes: HolderType[];
  fieldsByHolderType: Record<string, FieldDefinition[]>;
  summaryByHolderType: Record<string, HolderTypeSummaryField[]>;
  activeZoneByHolderType: Record<string, HolderTypeActiveZoneField[]>;
}

export default function DashboardSettingsView({
  settings,
  holderTypes,
  fieldsByHolderType,
  summaryByHolderType,
  activeZoneByHolderType,
}: DashboardSettingsViewProps) {
  return (
    <SettingsSection
      title="Dashboard"
      description="Personaliza qué información aparece en el panel operacional y cómo se muestra."
    >
      <ActiveHolderFieldsSection
        holderTypes={holderTypes}
        fieldsByHolderType={fieldsByHolderType}
        activeZoneByHolderType={activeZoneByHolderType}
      />
      <FeedSettingsSection settings={settings} />
      <SummaryFieldsSection
        holderTypes={holderTypes}
        fieldsByHolderType={fieldsByHolderType}
        summaryByHolderType={summaryByHolderType}
      />
    </SettingsSection>
  );
}
