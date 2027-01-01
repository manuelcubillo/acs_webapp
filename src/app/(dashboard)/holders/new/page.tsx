/**
 * /holders/new — Create holder
 *
 * Requires ?holderTypeId=uuid in the URL.
 * If missing, shows a holder type picker instead.
 * Accessible to: admin | master
 */

import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdmin, getCurrentUserProfile, AuthenticationError, AuthorizationError } from "@/lib/api";
import {
  listHolderTypes,
  getHolderTypeWithFullSchema,
} from "@/lib/dal";
import { excludeSystemFields } from "@/lib/fields/system";
import DashboardShell from "@/components/layout/DashboardShell";
import HolderNewClient from "./HolderNewClient";
import { Button } from "@/components/ui/button";
import type { FieldDefinitionShape } from "@/lib/validation/types";
import type { ValidationRules } from "@/lib/validation/types";

export const dynamic = "force-dynamic";

const TEXT = {
  TITLE:        "Nuevo titular",
  PICK_TYPE:    "Selecciona el tipo de titular:",
  NO_TYPES_PRE: "No hay tipos de titular. Crea uno primero en",
  TYPES_LINK:   "Tipos de titular",
  TYPE_LABEL:   "Tipo:",
  BACK_TO_HOLDERS: "Volver a titulares",
} as const;

interface NewHolderPageProps {
  searchParams: Promise<{ holderTypeId?: string }>;
}

export default async function NewHolderPage({ searchParams }: NewHolderPageProps) {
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
  const { holderTypeId } = await searchParams;
  const userProfile = await getCurrentUserProfile();

  // ── No holder type selected → show picker ──────────────────────────────────
  if (!holderTypeId) {
    const holderTypes = await listHolderTypes(tenantId).catch(() => []);
    return (
      <DashboardShell
        title={TEXT.TITLE}
        role={role}
        userName={userProfile.name ?? undefined}
        userAvatarUrl={userProfile.avatarUrl}
      >
        <div className="mx-auto max-w-[480px]">
          <Link
            href="/holders"
            className="mb-5 flex w-fit items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            {TEXT.BACK_TO_HOLDERS}
          </Link>

          <h1 className="mb-1.5 font-heading text-[22px] font-extrabold text-foreground">
            {TEXT.TITLE}
          </h1>
          <p className="mb-6 text-sm text-muted-foreground">
            {TEXT.PICK_TYPE}
          </p>

          {holderTypes.length === 0 ? (
            <div className="text-sm text-muted-foreground">
              {TEXT.NO_TYPES_PRE}{" "}
              <Link href="/holder-types/new" className="text-primary hover:underline">
                {TEXT.TYPES_LINK}
              </Link>
              .
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {holderTypes.map((ct) => (
                <Button
                  key={ct.id}
                  asChild
                  variant="outline"
                  className="h-auto w-full justify-start px-4.5 py-3.5 text-sm font-semibold"
                >
                  <Link href={`/holders/new?holderTypeId=${ct.id}`}>{ct.name}</Link>
                </Button>
              ))}
            </div>
          )}
        </div>
      </DashboardShell>
    );
  }

  // ── Holder type selected → show form ────────────────────────────────────────
  let schema;
  try {
    schema = await getHolderTypeWithFullSchema(holderTypeId, tenantId);
  } catch {
    redirect("/holders/new");
  }

  // System fields are server-owned — the operator must never set one by hand,
  // and the presence field in particular is flipped only by scanning or by the
  // switch on /presence.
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

  return (
    <DashboardShell
      title={TEXT.TITLE}
      role={role}
      userName={userProfile.name ?? undefined}
      userAvatarUrl={userProfile.avatarUrl}
    >
      <div className="mx-auto max-w-[600px] rounded-xl border bg-card p-7">
        <h1 className="mb-1 font-heading text-xl font-extrabold text-foreground">
          {TEXT.TITLE}
        </h1>
        <p className="mb-6 text-sm text-muted-foreground">
          {TEXT.TYPE_LABEL} <strong>{schema.name}</strong>
        </p>

        <HolderNewClient holderTypeId={holderTypeId} fields={fields} />
      </div>
    </DashboardShell>
  );
}
