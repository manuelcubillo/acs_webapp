/**
 * Tenant scope for the card-type child tables.
 *
 * `field_definitions`, `action_definitions` and `scan_validations` have no
 * `tenant_id`: they reach their tenant only through
 * `card_type_id → card_types.tenant_id`. A DAL function that filters those
 * tables by their own id alone is therefore not tenant-scoped, and nothing
 * fails when the join is missing. The predicate is written once, here, so a
 * missing join is a missing call that `pnpm dal:check` and a reviewer can see.
 *
 * Neither helper looks at `card_types.status`: an archived or inactive card
 * type still belongs to its tenant. Lifecycle filtering is a separate,
 * opt-in concern (see `./scopes`).
 */

import { eq, and, exists, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db } from "@/lib/db";
import { cardTypes } from "@/lib/db/schema";
import { NotFoundError } from "./errors";

/**
 * Restrict a statement on a card-type child table to rows whose card type
 * belongs to `tenantId`.
 *
 * Renders a correlated
 * `EXISTS (SELECT 1 FROM card_types WHERE card_types.id = <column> AND card_types.tenant_id = $tenantId)`,
 * so it composes inside the `where` of a select, update or delete on the child
 * table without changing the statement's shape (no join, no extra columns).
 *
 * @param cardTypeIdColumn - The child table's `card_type_id` column, e.g. `fieldDefinitions.cardTypeId`.
 * @param tenantId         - Tenant UUID from the authenticated session.
 *
 * @example
 * db.update(fieldDefinitions)
 *   .set({ isActive: false })
 *   .where(and(
 *     eq(fieldDefinitions.id, id),
 *     cardTypeInTenant(fieldDefinitions.cardTypeId, tenantId),
 *   ))
 */
export function cardTypeInTenant(
  cardTypeIdColumn: PgColumn,
  tenantId: string,
): SQL {
  return exists(
    db
      .select({ one: sql`1` })
      .from(cardTypes)
      .where(
        and(
          eq(cardTypes.id, cardTypeIdColumn),
          eq(cardTypes.tenantId, tenantId),
        ),
      ),
  );
}

/**
 * Refuse a card type id that does not belong to `tenantId`.
 *
 * For writes that take a card type id from the caller and insert child rows
 * under it, where there is no existing row to put {@link cardTypeInTenant} on.
 * Any lifecycle status passes: archived types still belong to the tenant.
 *
 * @param cardTypeId - Card type UUID supplied by the caller.
 * @param tenantId   - Tenant UUID from the authenticated session.
 * @throws {NotFoundError} If the card type does not exist within the tenant.
 *   Another tenant's card type is reported exactly like a missing one, and the
 *   message never names the tenant.
 */
export async function assertCardTypeInTenant(
  cardTypeId: string,
  tenantId: string,
): Promise<void> {
  const [row] = await db
    .select({ id: cardTypes.id })
    .from(cardTypes)
    .where(and(eq(cardTypes.id, cardTypeId), eq(cardTypes.tenantId, tenantId)))
    .limit(1);

  if (!row) {
    throw new NotFoundError("CardType", cardTypeId);
  }
}
