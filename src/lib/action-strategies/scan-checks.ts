/**
 * Scan validation including what the tenant's strategy has to say.
 *
 * `validateScan` evaluates the rules a tenant configures, one field each. A
 * strategy can know things no single-field rule expresses (the invitation
 * balance is two fields added up), so its checks are appended here. Every
 * surface that shows scan results goes through this function, otherwise the
 * notice would vanish the next time the holder is refreshed.
 *
 * Pure: the caller loads the data, in parallel with whatever else it needs.
 */
import type {
  ActionDefinitionWithField,
  EnrichedFieldValue,
  ScanValidationWithField,
} from "@/lib/dal/types";
import {
  validateScan,
  type ScanValidationResult,
} from "@/lib/validation/scan-validator";
import { resolveActionStrategy } from "./resolve-strategy";

export interface ScanCheckSources {
  /** Active scan validation rules of the holder type. */
  rules: ScanValidationWithField[];
  /** Active actions of the holder type. */
  actions: ActionDefinitionWithField[];
  /** The tenant's `scan_strategy`. */
  scanStrategy: string;
}

/**
 * Evaluate a holder's configured rules plus its tenant strategy's own checks.
 *
 * @param fields  - The holder's current field values.
 * @param sources - Rules, actions and strategy, which do not change mid-scan.
 * @returns The combined result; identical to `validateScan` for a strategy
 *   that contributes nothing.
 */
export function validateHolderScan(
  fields: EnrichedFieldValue[],
  { rules, actions, scanStrategy }: ScanCheckSources,
): ScanValidationResult {
  const base = validateScan(fields, rules);
  const extra =
    resolveActionStrategy(scanStrategy).getScanChecks?.({ fields, actions }) ?? [];
  if (extra.length === 0) return base;

  return {
    passed: base.passed && extra.every((check) => check.passed),
    results: [...base.results, ...extra],
  };
}
