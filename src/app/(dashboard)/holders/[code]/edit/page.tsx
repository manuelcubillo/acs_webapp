/**
 * /holders/[code]/edit — Edit holder field values
 *
 * The holder code itself cannot be changed here.
 * Accessible to: admin | master
 */

import { redirect } from "next/navigation";
import { requireAdmin, getCurrentUserProfile, AuthenticationError, AuthorizationError } from "@/lib/api";
import {
  getHolderByCode,
  getHolderTypeWithFullSchema,
} from "@/lib/dal";
import { buildPhotoReadUrlMap } from "@/lib/dal/photo-urls";
import {
  resolveHolderOrigin,
  type RawOriginParams,
} from "@/lib/holders/return-origin";
import { excludeSystemFields } from "@/lib/fields/system";
import DashboardShell from "@/components/layout/DashboardShell";
import HolderEditClient from "./HolderEditClient";
import HolderLifecycleControls from "@/components/holders/HolderLifecycleControls";
import type { FieldDefinitionShape } from "@/lib/validation/types";
import type { ValidationRules } from "@/lib/validation/types";

export const dynamic = "force-dynamic";

const TEXT = {
  TITLE:     "Editar titular",
  CODE:      "Código:",
} as const;

interface EditHolderPageProps {
  params: Promise<{ code: string }>;
  /**
   * The origin the holder detail was reached from, forwarded here so leaving the
   * editor returns to that detail with its back link — and therefore the
   * operator's filtered list — still intact. See `@/lib/holders/return-origin`.
   */
  searchParams: Promise<RawOriginParams>;
}

export default async function EditHolderPage({ params, searchParams }: EditHolderPageProps) {
  // ── Auth ──────────────────────────────────────────────────────────────────
  let context;
  try {
    context = await requireAdmin();
  } catch (e) {
    if (e instanceof AuthenticationError) redirect("/login");
    if (e instanceof AuthorizationError) redirect("/holders");
    throw e;
  }

  const { tenantId, role } = context;
  const [{ code }, originParams] = await Promise.all([params, searchParams]);
  const decodedCode = decodeURIComponent(code);

  // Cancelling or saving returns to the detail page carrying the same origin,
  // so its back link still points at the list the operator started from.
  const { forwardQuery, holderListQuery } = resolveHolderOrigin(originParams);
  const detailHref = `/holders/${encodeURIComponent(decodedCode)}${forwardQuery}`;

  // ── Data ──────────────────────────────────────────────────────────────────
  let holder;
  try {
    holder = await getHolderByCode(decodedCode, tenantId);
  } catch {
    redirect("/holders");
  }

  let schema;
  try {
    schema = await getHolderTypeWithFullSchema(holder.holderTypeId, tenantId);
  } catch {
    redirect("/holders");
  }

  // Same rule as the create form: system fields never render as inputs.
  const fields: FieldDefinitionShape[] = excludeSystemFields(schema.fieldDefinitions)
    .filter((f) => f.isActive)
    .map((f) => ({
      id: f.id,
      name: f.name,
      label: f.label,
      fieldType: f.fieldType,
      isRequired: f.isRequired,
      validationRules: f.validationRules as ValidationRules | null,
    }));

  // Build initial values map from existing field values.
  //
  // Scoped to the fields the form actually renders. `useHolderForm` seeds its
  // state from this map and submits it WHOLESALE, so a value included here but
  // not rendered would be silently re-written on every save. For the presence
  // field that is not harmless: the re-write fires the `field_values_touch`
  // trigger, and "Dentro desde" would reset to the moment somebody edited an
  // unrelated field.
  const renderedFieldIds = new Set(fields.map((f) => f.id));
  const initialValues: Record<string, unknown> = {};
  for (const fv of holder.fields) {
    if (!renderedFieldIds.has(fv.fieldDefinitionId)) continue;
    initialValues[fv.fieldDefinitionId] = fv.value;
  }

  // Pre-sign photo keys so the form can preview them without round-tripping.
  const [photoReadUrls, userProfile] = await Promise.all([
    buildPhotoReadUrlMap(holder),
    getCurrentUserProfile(),
  ]);

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <DashboardShell
      title={TEXT.TITLE}
      role={role}
      userName={userProfile.name ?? undefined}
      userAvatarUrl={userProfile.avatarUrl}
    >
      <div className="mx-auto flex max-w-[600px] flex-col gap-6">
        <div className="rounded-xl border bg-card p-7">
          <h1 className="mb-1 font-heading text-xl font-extrabold text-foreground">
            {TEXT.TITLE}
          </h1>
          <p className="mb-6 text-sm text-muted-foreground">
            {TEXT.CODE}{" "}
            <span className="font-mono font-bold">{decodedCode}</span>
          </p>

          <HolderEditClient
            holderId={holder.id}
            holderCode={decodedCode}
            fields={fields}
            initialValues={initialValues}
            photoReadUrls={photoReadUrls}
            returnHref={detailHref}
          />
        </div>

        {/* Lifecycle state controls (admin) — activate / deactivate / archive. */}
        <HolderLifecycleControls
          holderId={holder.id}
          initialStatus={holder.status}
          listQuery={holderListQuery}
        />
      </div>
    </DashboardShell>
  );
}
