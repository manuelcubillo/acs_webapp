/**
 * External REST API — GET /api/holders/[code]
 *
 * Public-facing endpoint for devices (scanners, kiosks) to fetch a holder
 * by what it read: `[code]` is a credential identifier, not the holder's number.
 *
 * Authentication:
 *   The tenant is identified by the `x-tenant-id` request header.
 *   In production this should be replaced by API key / signed JWT validation.
 *
 * Response:
 *   200 { success: true,  data: HolderWithFields }
 *   401 { success: false, error: "Missing x-tenant-id header" }
 *   403 { success: false, error: "El titular está archivado", code: "HOLDER_ARCHIVED" }
 *   403 { success: false, error: "Este carnet está bloqueado", code: "CREDENTIAL_BLOCKED" }
 *   404 { success: false, error: "Holder not found" }
 *
 * An archived holder is denied by STATE (403), not reported as missing (404):
 * the resource exists but is in the trash. `inactive` / `expired` holders are
 * still readable — being switched off does not hide the record from a read.
 */

import type { NextRequest } from "next/server";
import { getHolderByCredential } from "@/lib/dal";
import { signHolderPhotos } from "@/lib/dal/photo-urls";
import { isArchived } from "@/lib/server/lifecycle";
import { resolveCredentialGate } from "@/lib/server/credentials/credential-gate";
import { LIFECYCLE_SCAN_MESSAGES } from "@/lib/validation/messages";
import { getTenantFromHeader } from "@/lib/api/auth";
import { CredentialBlockedError } from "@/lib/api/errors";
import { routeHandler, apiSuccess, apiError } from "@/lib/api/response";

interface RouteParams {
  params: Promise<{ code: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  return routeHandler(async () => {
    const tenantId = getTenantFromHeader(request);
    const { code } = await params;

    const { credential, holder: raw } = await getHolderByCredential(code, tenantId);

    const credentialGate = resolveCredentialGate(credential.status);
    if (credentialGate.outcome === "denied_blocked") {
      throw new CredentialBlockedError(credentialGate.reason ?? "");
    }

    // Archived holders are denied by state, not returned as normal resources.
    if (isArchived(raw.status)) {
      return apiError(LIFECYCLE_SCAN_MESSAGES.archived, 403, "HOLDER_ARCHIVED");
    }

    // External readers receive presigned URLs (15 min TTL) in place of object keys.
    const holder = await signHolderPhotos(raw);
    return apiSuccess(holder);
  });
}
