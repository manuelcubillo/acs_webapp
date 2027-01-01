/**
 * Holder / holder type lifecycle service — barrel export.
 *
 * Three-state model plus a reserved fourth:
 *   active   → operational
 *   inactive → switched off, kept forever, never in the trash
 *   expired  → holders only; reserved for future automatic expiry, behaves as
 *              `inactive` everywhere today
 *   archived → in the trash, counting down to physical deletion
 *
 * See ADR `docs/context/decisions/2026-07-17-card-lifecycle-archiving.md`.
 */

export {
  activateHolder,
  deactivateHolder,
  archiveHolder,
  restoreHolder,
  type LifecycleActor,
} from "./holders";

export {
  activateHolderType,
  deactivateHolderType,
  archiveHolderType,
  restoreHolderType,
  type HolderTypeCascadeResult,
} from "./holder-types";

export {
  getEffectiveRetentionDays,
  computePurgeDueAt,
  daysUntilPurge,
} from "./retention";

export {
  hardDeleteArchivedHolder,
  hardDeleteArchivedHolderType,
  hardDeleteAllArchived,
  purgeExpiredArchivedRecords,
  type EmptyTrashResult,
  type TenantPurgeSummary,
  type PurgeResult,
} from "./purge";

export {
  assertTransitionAllowed,
  assertCanRestore,
  targetStatus,
  isOff,
  isArchived,
  OFF_STATUSES,
  LIVE_STATUSES,
  type LifecycleTransition,
} from "./state-machine";

export {
  resolveLifecycleGate,
  buildLifecycleScanCheck,
  type LifecycleGateOutcome,
  type LifecycleGateResult,
} from "./scan-gate";
