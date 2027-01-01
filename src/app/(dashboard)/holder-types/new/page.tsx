/**
 * /holder-types/new — Create Holder Type Wizard
 *
 * Full 4-step wizard to create a new holder type.
 * Accessible to: master only
 */

import { redirect } from "next/navigation";
import {
  requireMaster,
  getCurrentUserProfile,
  AuthenticationError,
  AuthorizationError,
} from "@/lib/api";
import DashboardShell from "@/components/layout/DashboardShell";
import HolderTypeWizard from "@/components/holder-types/HolderTypeWizard";

export const dynamic = "force-dynamic";

export default async function NewHolderTypePage() {
  // ── Auth guard ────────────────────────────────────────────────────────────
  let context;
  try {
    context = await requireMaster();
  } catch (e) {
    if (e instanceof AuthenticationError) redirect("/login");
    if (e instanceof AuthorizationError) redirect("/holder-types");
    throw e;
  }

  const { role } = context;
  const userProfile = await getCurrentUserProfile();

  return (
    <DashboardShell
      title="Nuevo tipo de titular"
      role={role}
      userName={userProfile.name ?? undefined}
      userAvatarUrl={userProfile.avatarUrl}
    >
      {/* Full-height wizard layout */}
      <div className="flex h-full flex-col">
        <HolderTypeWizard />
      </div>
    </DashboardShell>
  );
}
