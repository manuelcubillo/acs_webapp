/**
 * /holder-types — Holder Type List
 *
 * Lists all holder types for the current tenant.
 * Accessible to: operator | admin | master
 * Edit buttons shown to: master only
 */

import { redirect } from "next/navigation";
import Link from "next/link";
import { Plus } from "lucide-react";
import {
  requireOperator,
  getCurrentUserProfile,
  AuthenticationError,
  AuthorizationError,
} from "@/lib/api";
import { getHolderTypeWithFullSchema, listHolderTypes } from "@/lib/dal";
import DashboardShell from "@/components/layout/DashboardShell";
import HolderTypeList from "@/components/holder-types/HolderTypeList";
import FlashMessage from "@/components/shared/FlashMessage";
import { Button } from "@/components/ui/button";
import type { HolderTypeWithFullSchema } from "@/lib/dal";

export const dynamic = "force-dynamic";

const TEXT = {
  TITLE:        "Tipos de titular",
  EMPTY:        "No hay tipos definidos todavía.",
  COUNT_SINGLE: "tipo de titular",
  COUNT_PLURAL: "tipos de titular",
  BTN_NEW:      "Nuevo tipo",
} as const;

/**
 * Resolve a lifecycle redirect flash code to a message. `type-archived` carries
 * the cascade size in `n` (how many holders were archived with the type).
 */
function resolveFlash(flash?: string, n?: string): string | undefined {
  if (flash !== "type-archived") return undefined;
  const count = Number(n);
  if (!Number.isFinite(count) || count <= 0) {
    return "Tipo de titular archivado. Se ha movido a la papelera.";
  }
  const holders = count === 1 ? "titular" : "titulares";
  return `Tipo de titular archivado, junto con ${count} ${holders}.`;
}

interface HolderTypesPageProps {
  searchParams: Promise<{ flash?: string; n?: string }>;
}

export default async function HolderTypesPage({
  searchParams,
}: HolderTypesPageProps) {
  // ── Auth guard ────────────────────────────────────────────────────────────
  let context;
  try {
    context = await requireOperator();
  } catch (e) {
    if (e instanceof AuthenticationError) redirect("/login");
    if (e instanceof AuthorizationError) redirect("/dashboard");
    throw e;
  }

  const { tenantId, role } = context;
  const isMaster = role === "master";

  const { flash, n } = await searchParams;
  const flashMessage = resolveFlash(flash, n);

  // ── Data fetching ─────────────────────────────────────────────────────────
  // listHolderTypes returns HolderType[], but we need full schema for the holder stats.
  // Fetch basic list first, then enrich (small tenants won't have many types).
  const [baseTypes, userProfile] = await Promise.all([
    listHolderTypes(tenantId).catch(() => []),
    getCurrentUserProfile(),
  ]);

  const holderTypes: HolderTypeWithFullSchema[] = (
    await Promise.all(
      baseTypes.map((ct) =>
        getHolderTypeWithFullSchema(ct.id, tenantId).catch(() => null),
      ),
    )
  ).filter((ct): ct is HolderTypeWithFullSchema => ct !== null);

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
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="font-heading text-2xl font-extrabold text-foreground">
            {TEXT.TITLE}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {holderTypes.length === 0
              ? TEXT.EMPTY
              : `${holderTypes.length} ${holderTypes.length !== 1 ? TEXT.COUNT_PLURAL : TEXT.COUNT_SINGLE}`}
          </p>
        </div>

        {isMaster && (
          <Button asChild>
            <Link href="/holder-types/new">
              <Plus className="size-4" strokeWidth={2} />
              {TEXT.BTN_NEW}
            </Link>
          </Button>
        )}
      </div>

      {/* List */}
      <HolderTypeList holderTypes={holderTypes} canEdit={isMaster} />
    </DashboardShell>
  );
}
