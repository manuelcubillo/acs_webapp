/**
 * Reusable Drizzle scopes for the holder / holder type lifecycle.
 *
 * These are opt-in query fragments, deliberately NOT baked into the DAL's
 * primary lookups. See the warning on {@link notArchived}.
 */

import { ne, eq, and, isNotNull, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { holders, holderTypes } from "@/lib/db/schema";

/**
 * Exclude archived (trashed) rows from a query.
 *
 * Archived rows are pending physical deletion and must not appear in normal
 * management lists or searches. `inactive` and `expired` rows are NOT excluded:
 * they are operationally switched off, not deleted, and stay visible.
 *
 * ⚠️ NEVER apply this to the scan lookup path (`getHolderByCode` and friends).
 * Scanning an archived holder must explicitly DENY it — a blind filter would turn
 * that denial into "holder not found" and break the scan semantics. `getHolderByCode`
 * is shared by the scan path, the holder detail page and the external device API,
 * which is exactly why the filter lives here as opt-in rather than inside it.
 *
 * @param statusColumn - The `status` column of `holders` or `holder_types`.
 *
 * @example
 * db.select().from(holders).where(and(eq(holders.tenantId, tenantId), notArchived(holders.status)))
 */
export function notArchived(statusColumn: PgColumn): SQL {
  return ne(statusColumn, "archived");
}

/**
 * Select only archived rows — the inverse of {@link notArchived}.
 * Used by the "Archived" trash view (phase 4) and the purge job (phase 5).
 *
 * @param statusColumn - The `status` column of `holders` or `holder_types`.
 */
export function onlyArchived(statusColumn: PgColumn): SQL {
  return eq(statusColumn, "archived");
}

/**
 * Match the holders a given holder type dragged into the trash with it.
 *
 * Restoring a holder type must revive exactly these, leaving holders that were
 * archived individually (archived_via_type_id IS NULL) in the trash.
 *
 * @param holderTypeId - The holder type whose cascade is being addressed.
 */
export function archivedViaType(holderTypeId: string): SQL {
  return and(
    isNotNull(holders.archivedViaTypeId),
    eq(holders.archivedViaTypeId, holderTypeId),
  )!;
}

/** Convenience: non-archived holders for a tenant. */
export function tenantHoldersNotArchived(tenantId: string): SQL {
  return and(eq(holders.tenantId, tenantId), notArchived(holders.status))!;
}

/** Convenience: non-archived holder types for a tenant. */
export function tenantHolderTypesNotArchived(tenantId: string): SQL {
  return and(eq(holderTypes.tenantId, tenantId), notArchived(holderTypes.status))!;
}
