/**
 * Tenant scope for the holder-type child tables.
 *
 * `field_definitions`, `action_definitions` and `scan_validations` have no
 * `tenant_id`: they reach their tenant only through
 * `holder_type_id → holder_types.tenant_id`. A DAL function that filters those
 * tables by their own id alone is therefore not tenant-scoped, and nothing
 * fails when the join is missing. The predicate is written once, here, so a
 * missing join is a missing call that `pnpm dal:check` and a reviewer can see.
 *
 * Neither helper looks at `holder_types.status`: an archived or inactive holder
 * type still belongs to its tenant. Lifecycle filtering is a separate,
 * opt-in concern (see `./scopes`).
 */

import { eq, and, exists, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db } from "@/lib/db";
import { holderTypes } from "@/lib/db/schema";
import { NotFoundError } from "./errors";

/**
 * Restrict a statement on a holder-type child table to rows whose holder type
 * belongs to `tenantId`.
 *
 * Renders a correlated
 * `EXISTS (SELECT 1 FROM holder_types WHERE holder_types.id = <column> AND holder_types.tenant_id = $tenantId)`,
 * so it composes inside the `where` of a select, update or delete on the child
 * table without changing the statement's shape (no join, no extra columns).
 *
 * @param holderTypeIdColumn - The child table's `holder_type_id` column, e.g. `fieldDefinitions.holderTypeId`.
 * @param tenantId         - Tenant UUID from the authenticated session.
 *
 * @example
 * db.update(fieldDefinitions)
 *   .set({ isActive: false })
 *   .where(and(
 *     eq(fieldDefinitions.id, id),
 *     holderTypeInTenant(fieldDefinitions.holderTypeId, tenantId),
 *   ))
 */
export function holderTypeInTenant(
  holderTypeIdColumn: PgColumn,
  tenantId: string,
): SQL {
  return exists(
    db
      .select({ one: sql`1` })
      .from(holderTypes)
      .where(
        and(
          eq(holderTypes.id, holderTypeIdColumn),
          eq(holderTypes.tenantId, tenantId),
        ),
      ),
  );
}

/**
 * Refuse a holder type id that does not belong to `tenantId`.
 *
 * For writes that take a holder type id from the caller and insert child rows
 * under it, where there is no existing row to put {@link holderTypeInTenant} on.
 * Any lifecycle status passes: archived types still belong to the tenant.
 *
 * @param holderTypeId - Holder type UUID supplied by the caller.
 * @param tenantId   - Tenant UUID from the authenticated session.
 * @throws {NotFoundError} If the holder type does not exist within the tenant.
 *   Another tenant's holder type is reported exactly like a missing one, and the
 *   message never names the tenant.
 */
export async function assertHolderTypeInTenant(
  holderTypeId: string,
  tenantId: string,
): Promise<void> {
  const [row] = await db
    .select({ id: holderTypes.id })
    .from(holderTypes)
    .where(and(eq(holderTypes.id, holderTypeId), eq(holderTypes.tenantId, tenantId)))
    .limit(1);

  if (!row) {
    throw new NotFoundError("HolderType", holderTypeId);
  }
}
