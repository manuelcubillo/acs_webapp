"use server";

/**
 * Dashboard Server Actions
 *
 * lookupHolder: validates that a holder code exists for the current tenant.
 * Used by QuickCodeInput to decide whether to navigate or show an error.
 */

import { requireOperator, AuthenticationError, AuthorizationError } from "@/lib/api";
import { getHolderByCode } from "@/lib/dal";
import { NotFoundError } from "@/lib/dal";

export interface LookupHolderResult {
  found: boolean;
  /** Exact code from DB (case-normalised) when found. */
  code?: string;
  error?: string;
}

/**
 * Check whether a holder with the given code exists for the caller's tenant.
 *
 * @param rawCode - The code the user entered (may have leading/trailing spaces).
 * @returns LookupHolderResult — { found: true, code } or { found: false, error }.
 */
export async function lookupHolder(rawCode: string): Promise<LookupHolderResult> {
  const code = rawCode.trim();
  if (!code) return { found: false, error: "Introduce un código" };

  let context;
  try {
    context = await requireOperator();
  } catch (e) {
    if (e instanceof AuthenticationError) return { found: false, error: "Sesión no válida" };
    if (e instanceof AuthorizationError) return { found: false, error: "Sin permiso" };
    return { found: false, error: "Error de autenticación" };
  }

  try {
    const holder = await getHolderByCode(code, context.tenantId);
    return { found: true, code: holder.code };
  } catch (e) {
    if (e instanceof NotFoundError) return { found: false, error: "Titular no encontrado" };
    return { found: false, error: "Error al buscar" };
  }
}
