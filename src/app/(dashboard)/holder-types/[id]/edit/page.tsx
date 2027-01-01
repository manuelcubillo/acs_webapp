/**
 * /holder-types/[id]/edit — Edit Holder Type Wizard
 *
 * The 5-step wizard pre-populated from the existing holder type data.
 * Accessible to: master only
 *
 * Key mapping convention:
 *   Each existing FieldDefinitionDraft uses the DB field `id` as its `tempId`.
 *   This allows ActionDefinitionDraft.targetFieldTempId and
 *   ScanValidationDraft.fieldTempId to directly reference existing field IDs,
 *   which simplifies the tempId→realId resolution in the hook's submit logic.
 */

import { redirect, notFound } from "next/navigation";
import {
  requireMaster,
  getCurrentUserProfile,
  AuthenticationError,
  AuthorizationError,
} from "@/lib/api";
import { getHolderTypeWithFullSchema } from "@/lib/dal";
import { excludeSystemFields, excludeSystemActions } from "@/lib/fields/system";
import DashboardShell from "@/components/layout/DashboardShell";
import HolderTypeWizard from "@/components/holder-types/HolderTypeWizard";
import type {
  WizardInitialData,
  FieldDefinitionDraft,
  ActionDefinitionDraft,
  ScanValidationDraft,
  FieldType,
  ActionType,
  ScanValidationSeverity,
} from "@/hooks/useHolderTypeWizard";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function EditHolderTypePage({ params }: PageProps) {
  const { id } = await params;

  // ── Auth guard ─────────────────────────────────────────────────────────────
  let context;
  try {
    context = await requireMaster();
  } catch (e) {
    if (e instanceof AuthenticationError) redirect("/login");
    if (e instanceof AuthorizationError) redirect(`/holder-types/${id}`);
    throw e;
  }

  const { tenantId, role } = context;

  // ── Data fetching ──────────────────────────────────────────────────────────
  let holderType;
  try {
    holderType = await getHolderTypeWithFullSchema(id, tenantId);
  } catch {
    notFound();
  }

  const userProfile = await getCurrentUserProfile();

  // Map DB fields to FieldDefinitionDraft.
  // Convention: tempId === field.id (DB UUID) so actions and scan validations
  // can reference them by targetFieldTempId / fieldTempId directly.
  // System rows are dropped BEFORE the tempId mapping, so they never enter the
  // draft state at all. If one did, the wizard's diffing would treat it as a
  // user-owned row: reordering could move it, and removing it would deactivate
  // the presence field out from under the feature.
  const fieldDrafts: FieldDefinitionDraft[] = excludeSystemFields(holderType.fieldDefinitions)
    .filter((f) => f.isActive)
    .sort((a, b) => a.position - b.position)
    .map((f, i) => ({
      tempId: f.id,       // <— key convention: tempId === DB id
      id: f.id,
      name: f.name,
      label: f.label,
      fieldType: f.fieldType as FieldType,
      isRequired: f.isRequired,
      position: i,
      defaultValue: f.defaultValue ?? null,
      validationRules: f.validationRules as { rules: { rule: string; value: unknown; message?: string }[] } | null,
    }));

  // Map action definitions. targetFieldTempId === targetFieldDefinitionId
  // (which matches the field draft's tempId === field.id convention).
  const actionDrafts: ActionDefinitionDraft[] = excludeSystemActions(holderType.actionDefinitions)
    .filter((a) => a.isActive)
    .map((a) => ({
      tempId: crypto.randomUUID(),
      id: a.id,
      name: a.name,
      actionType: a.actionType as ActionType,
      targetFieldTempId: a.targetFieldDefinitionId,  // DB ID matches field tempId
      config: a.config as { amount?: number } | null,
      icon: a.icon ?? null,
      color: a.color ?? null,
      position: a.position,
      isAutoExecute: a.isAutoExecute ?? false,
    }));

  // Map scan validation definitions. fieldTempId === fieldDefinitionId.
  const scanValidationDrafts: ScanValidationDraft[] = holderType.scanValidations
    .filter((sv) => sv.isActive)
    .sort((a, b) => a.position - b.position)
    .map((sv) => ({
      tempId: crypto.randomUUID(),
      id: sv.id,
      fieldTempId: sv.fieldDefinitionId,   // DB ID matches field tempId
      rule: sv.rule,
      value: sv.value,
      errorMessage: sv.errorMessage,
      severity: sv.severity as ScanValidationSeverity,
      position: sv.position,
    }));

  const initialData: WizardInitialData = {
    holderTypeId: holderType.id,
    basicInfo: {
      name: holderType.name,
      description: holderType.description ?? "",
      // The designation IS the state — there is nothing else to read.
      presenceEnabled: holderType.presenceFieldDefinitionId !== null,
    },
    fields: fieldDrafts,
    actions: actionDrafts,
    scanValidations: scanValidationDrafts,
  };

  return (
    <DashboardShell
      title={`Editar: ${holderType.name}`}
      role={role}
      userName={userProfile.name ?? undefined}
      userAvatarUrl={userProfile.avatarUrl}
    >
      <div className="flex h-full flex-col">
        <HolderTypeWizard initialData={initialData} />
      </div>
    </DashboardShell>
  );
}
