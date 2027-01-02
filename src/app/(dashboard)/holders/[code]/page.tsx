/**
 * /holders/[code] — Holder Detail
 *
 * Shows all field values for a holder + executable actions + scan validation alerts.
 * Accessible to: operator | admin | master
 */

import { redirect } from "next/navigation";
import Link from "next/link";
import { Edit, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requireOperator, getCurrentUserProfile, AuthenticationError, AuthorizationError } from "@/lib/api";
import {
  getHolderByCode,
  getPrintableCredential,
  listHolderCredentials,
  getActionsForHolderType,
  getPresenceActionIdsByHolderType,
  getDashboardSettings,
  getScanValidationsByHolderType,
  listDesignsForHolderType,
  getTenantById,
} from "@/lib/dal";
import { signHolderPhotos, stripHolderPhotoKeys } from "@/lib/dal/photo-urls";
import {
  resolveHolderOrigin,
  type HolderOrigin,
  type RawOriginParams,
} from "@/lib/holders/return-origin";
import { signPhotoForReadOptional } from "@/lib/storage/read";
import { hasErrorLevelFailures } from "@/lib/validation/scan-validator";
import { validateHolderScan } from "@/lib/action-strategies";
import { resolveLifecycleGate } from "@/lib/server/lifecycle";
import type { CardDesignLayout } from "@/lib/card-designs/types";
import DashboardShell from "@/components/layout/DashboardShell";
import HolderDetailClient from "@/components/holders/HolderDetailClient";
import HolderCredentials from "@/components/holders/credentials/HolderCredentials";
import HolderStatusBadge from "@/components/shared/HolderStatusBadge";
import CardDesignPreviewButton from "@/components/card-designs/CardDesignPreviewButton";

export const dynamic = "force-dynamic";

const TEXT = {
  SHELL_TITLE:    "Detalle de titular",
  BACK_HOLDERS:     "Todos los titulares",
  BACK_ARCHIVED:  "Papelera",
  BACK_HISTORY:   "Historial de acciones",
  BACK_DASHBOARD: "Vista principal",
  BTN_EDIT:       "Editar",
  CREATED:        "Creado:",
  UPDATED:        "Modificado:",
} as const;

/** Back link wording per origin surface. */
const BACK_LABEL: Record<HolderOrigin, string> = {
  holders:     TEXT.BACK_HOLDERS,
  archived:  TEXT.BACK_ARCHIVED,
  history:   TEXT.BACK_HISTORY,
  dashboard: TEXT.BACK_DASHBOARD,
};

interface HolderDetailPageProps {
  params: Promise<{ code: string }>;
  /**
   * Where the operator came from, and the exact list view to return to. See
   * `src/lib/holders/return-origin.ts` — the blobs arrive from the URL and are
   * re-validated there before any href is built from them.
   */
  searchParams: Promise<RawOriginParams>;
}

export default async function HolderDetailPage({ params, searchParams }: HolderDetailPageProps) {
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
  const [{ code }, originParams] = await Promise.all([params, searchParams]);
  const decodedCode = decodeURIComponent(code);

  // Where "back" goes, and what the edit page has to carry so its own return
  // trip lands here with this same back link intact.
  const { origin, backHref, forwardQuery } = resolveHolderOrigin(originParams);
  const backLabel = BACK_LABEL[origin];
  const editHref = `/holders/${encodeURIComponent(decodedCode)}/edit${forwardQuery}`;
  const isAdmin = role === "admin" || role === "master";

  // ── Data ──────────────────────────────────────────────────────────────────
  let raw;
  try {
    raw = await getHolderByCode(decodedCode, tenantId);
  } catch {
    redirect("/holders");
  }

  // Consumed by the client components: photo values are presence flags, never
  // object keys (ADR `2026-09-08-card-payload-photo-key-redaction.md`).
  const clientHolder = stripHolderPhotoKeys(raw);
  // Consumed only by the design preview's photo map below — the one sanctioned
  // signed-URL consumer on this page. Never crosses to a client component.
  const signedHolder = await signHolderPhotos(raw);

  // Fetch actions, scan validations, dashboard settings, linked designs, and
  // the current user's topbar profile in parallel
  const [actions, svRules, settings, linkedDesigns, userProfile, presenceActionIds, printableCredential, holderCredentials, tenant] = await Promise.all([
    getActionsForHolderType(raw.holderTypeId, tenantId).catch(() => []),
    getScanValidationsByHolderType(raw.holderTypeId, tenantId).catch(() => []),
    getDashboardSettings(tenantId).catch(() => null),
    listDesignsForHolderType(tenantId, raw.holderTypeId).catch(() => []),
    getCurrentUserProfile(),
    getPresenceActionIdsByHolderType(tenantId).catch(
      (): Record<string, string> => ({}),
    ),
    // No `.catch`: a card printed with a guessed code is worse than an error.
    getPrintableCredential(raw.id, tenantId),
    // Managing cards is an administrator's job; operators never receive the list.
    isAdmin ? listHolderCredentials(raw.id, tenantId) : null,
    getTenantById(tenantId),
  ]);

  // The one action that renders as "Entrada / Salida" rather than a generic
  // toggle. Null when this holder type does not participate in presence.
  const presenceActionDefinitionId = presenceActionIds[raw.holderTypeId] ?? null;

  // Run scan validations (pure, never throws)
  const scanResult = validateHolderScan(raw.fields, {
    rules: svRules,
    actions,
    scanStrategy: tenant.scanStrategy,
  });

  // Lifecycle gate — gates the action buttons and is surfaced by the status
  // badge. The detail page itself stays informational (no scan log, no
  // auto-actions); only manual action execution is affected.
  const lifecycleGate = resolveLifecycleGate(
    raw.status,
    settings?.allowOverrideOnError ?? false,
  );

  // Pick the "card" kind design (most common for physical card preview)
  const previewDesign = linkedDesigns.find((d) => d.kind === "card") ?? linkedDesigns[0] ?? null;
  const previewLayout = previewDesign
    ? (() => {
        try {
          const raw = previewDesign.layout as unknown;
          if (raw && typeof raw === "object" && "version" in (raw as object)) {
            return raw as CardDesignLayout;
          }
        } catch { /* fall through */ }
        return null;
      })()
    : null;

  // Flatten holder field values into the shapes render.ts expects.
  // After signHolderPhotos(), photo `f.value` is already a signed URL.
  const fieldValues: Record<string, string> = {};
  const photoValues: Record<string, string> = {};
  for (const f of signedHolder.fields) {
    if (f.fieldType === "photo") {
      photoValues[f.fieldDefinitionId] = String(f.value ?? "");
    } else if (f.fieldType === "boolean") {
      fieldValues[f.fieldDefinitionId] = f.value ? "Sí" : "No";
    } else if (f.fieldType === "date" && f.value) {
      fieldValues[f.fieldDefinitionId] = new Date(f.value as string).toLocaleDateString("es-ES");
    } else if (Array.isArray(f.value)) {
      // A multi-select value is a string[]; `String()` would drop the spaces.
      fieldValues[f.fieldDefinitionId] = f.value.map((v) => String(v)).join(", ");
    } else {
      fieldValues[f.fieldDefinitionId] = String(f.value ?? "");
    }
  }

  // Pre-sign every static object key referenced by the preview layout's
  // image nodes so the renderer can resolve them without round-tripping.
  const staticImageUrls: Record<string, string> = {};
  if (previewLayout) {
    const keys = previewLayout.nodes
      .filter((n) => n.type === "image" && n.content.source === "static")
      .map((n) => {
        const c = (n as { content: { staticObjectKey?: string } }).content;
        return c.staticObjectKey ?? null;
      })
      .filter((k): k is string => typeof k === "string" && k.length > 0);
    await Promise.all(
      Array.from(new Set(keys)).map(async (k) => {
        const url = await signPhotoForReadOptional(k);
        if (url) staticImageUrls[k] = url;
      }),
    );
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <DashboardShell
      title={TEXT.SHELL_TITLE}
      role={role}
      userName={userProfile.name ?? undefined}
      userAvatarUrl={userProfile.avatarUrl}
    >
      <div className="mx-auto max-w-[720px]">
        {/* Back + edit — static, no state needed */}
        <div className="mb-5 flex items-center justify-between">
          <Link
            href={backHref}
            className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            {backLabel}
          </Link>

          <div className="flex items-center gap-2">
            {/* The card carries the credential, not the holder's number. With no
                active one there is nothing to print that would open. */}
            {previewLayout && printableCredential && (
              <CardDesignPreviewButton
                layout={previewLayout}
                fieldValues={fieldValues}
                photoValues={photoValues}
                staticImageUrls={staticImageUrls}
                cardCode={printableCredential.identifier}
                designName={previewDesign!.name}
                outputWidthCm={previewDesign!.outputWidthCm}
                outputHeightCm={previewDesign!.outputHeightCm}
              />
            )}
            {isAdmin && (
              <Button asChild variant="outline" size="sm">
                <Link href={editHref}>
                  <Edit className="size-3.5" strokeWidth={1.8} />
                  {TEXT.BTN_EDIT}
                </Link>
              </Button>
            )}
          </div>
        </div>

        {/* Lifecycle status — informational indicator (neutral, not a state color) */}
        <div className="mb-4">
          <HolderStatusBadge status={raw.status} />
        </div>

        {/*
          HolderDetailClient manages:
          - holder state (refreshed after each action)
          - scanResult state (re-evaluated after each action)
          - hasBlockingErrors (disables action buttons when true)
          - lifecycleGate (gates action buttons by holder status)
          This page does NOT log a scan entry or run auto-actions.
        */}
        <HolderDetailClient
          initialHolder={clientHolder}
          actions={actions}
          presenceActionDefinitionId={presenceActionDefinitionId}
          initialScanResult={scanResult}
          initialHasBlockingErrors={hasErrorLevelFailures(scanResult)}
          allowOverrideOnError={settings?.allowOverrideOnError ?? false}
          lifecycleGate={lifecycleGate}
        />

        {holderCredentials && (
          <HolderCredentials
            holderCode={raw.code}
            credentials={holderCredentials}
            readOnly={raw.status === "archived"}
          />
        )}

        {/* Metadata footer — static */}
        <div className="mt-4 flex gap-5 text-xs text-muted-foreground">
          <span>
            {TEXT.CREATED}{" "}
            {new Date(raw.createdAt).toLocaleDateString("es-ES", {
              day: "2-digit", month: "2-digit", year: "numeric",
            })}
          </span>
          {raw.updatedAt && raw.updatedAt !== raw.createdAt && (
            <span>
              {TEXT.UPDATED}{" "}
              {new Date(raw.updatedAt).toLocaleDateString("es-ES", {
                day: "2-digit", month: "2-digit", year: "numeric",
              })}
            </span>
          )}
        </div>
      </div>
    </DashboardShell>
  );
}
