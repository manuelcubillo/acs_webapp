/**
 * Drizzle Relations
 *
 * Defines relational mappings for Drizzle's relational query API (db.query.*).
 * These do not create SQL constraints — they enable type-safe eager loading
 * with the `with` clause in Drizzle queries.
 */

import { relations } from "drizzle-orm";
import { user, session, account } from "./auth";
import {
  tenants,
  holderTypes,
  fieldDefinitions,
  holders,
  credentials,
  holderSnapshots,
  fieldValues,
  actionDefinitions,
  actionLogs,
  scanValidations,
  dashboardSettings,
  holderTypeSummaryFields,
  holderTypeActiveZoneFields,
} from "./access-control";

// ─── Auth Relations ──────────────────────────────────────────────────────────

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  /** Actions performed by this user across all tenants */
  executedActionLogs: many(actionLogs),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));

// ─── Tenant Relations ────────────────────────────────────────────────────────

export const tenantsRelations = relations(tenants, ({ one, many }) => ({
  holderTypes: many(holderTypes),
  holders: many(holders),
  actionLogs: many(actionLogs),
  dashboardSettings: one(dashboardSettings, {
    fields: [tenants.id],
    references: [dashboardSettings.tenantId],
  }),
  holderTypeSummaryFields: many(holderTypeSummaryFields),
  holderTypeActiveZoneFields: many(holderTypeActiveZoneFields),
}));

// ─── Holder Type Relations ─────────────────────────────────────────────────────

export const holderTypesRelations = relations(holderTypes, ({ one, many }) => ({
  tenant: one(tenants, {
    fields: [holderTypes.tenantId],
    references: [tenants.id],
  }),
  fieldDefinitions: many(fieldDefinitions),
  holders: many(holders),
  actionDefinitions: many(actionDefinitions),
  scanValidations: many(scanValidations),
  summaryFields: many(holderTypeSummaryFields),
  activeZoneFields: many(holderTypeActiveZoneFields),
}));

// ─── Field Definition Relations ──────────────────────────────────────────────

export const fieldDefinitionsRelations = relations(
  fieldDefinitions,
  ({ one, many }) => ({
    holderType: one(holderTypes, {
      fields: [fieldDefinitions.holderTypeId],
      references: [holderTypes.id],
    }),
    fieldValues: many(fieldValues),
    actionDefinitions: many(actionDefinitions),
    scanValidations: many(scanValidations),
    summaryFields: many(holderTypeSummaryFields),
    activeZoneFields: many(holderTypeActiveZoneFields),
  }),
);

// ─── Holder Relations ──────────────────────────────────────────────────────────

export const holdersRelations = relations(holders, ({ one, many }) => ({
  holderType: one(holderTypes, {
    fields: [holders.holderTypeId],
    references: [holderTypes.id],
  }),
  tenant: one(tenants, {
    fields: [holders.tenantId],
    references: [tenants.id],
  }),
  fieldValues: many(fieldValues),
  actionLogs: many(actionLogs),
  /** Every frozen state this holder has ever held, newest last. */
  snapshots: many(holderSnapshots),
  /** Everything this holder can present at the door. */
  credentials: many(credentials),
}));

// ─── Credential Relations ─────────────────────────────────────────────────────

export const credentialsRelations = relations(credentials, ({ one }) => ({
  holder: one(holders, {
    fields: [credentials.holderId],
    references: [holders.id],
  }),
}));

// ─── Holder Snapshot Relations ─────────────────────────────────────────────────

export const holderSnapshotsRelations = relations(holderSnapshots, ({ one, many }) => ({
  tenant: one(tenants, {
    fields: [holderSnapshots.tenantId],
    references: [tenants.id],
  }),
  holder: one(holders, {
    fields: [holderSnapshots.holderId],
    references: [holders.id],
  }),
  /** The state this one superseded. Null on a holder's first snapshot. */
  previousSnapshot: one(holderSnapshots, {
    fields: [holderSnapshots.previousSnapshotId],
    references: [holderSnapshots.id],
    relationName: "snapshotChain",
  }),
  /** Log rows written while this snapshot was the one in force. */
  actionLogs: many(actionLogs),
}));

// ─── Field Value Relations ───────────────────────────────────────────────────

export const fieldValuesRelations = relations(fieldValues, ({ one }) => ({
  holder: one(holders, {
    fields: [fieldValues.holderId],
    references: [holders.id],
  }),
  fieldDefinition: one(fieldDefinitions, {
    fields: [fieldValues.fieldDefinitionId],
    references: [fieldDefinitions.id],
  }),
}));

// ─── Action Definition Relations ─────────────────────────────────────────────

export const actionDefinitionsRelations = relations(
  actionDefinitions,
  ({ one, many }) => ({
    holderType: one(holderTypes, {
      fields: [actionDefinitions.holderTypeId],
      references: [holderTypes.id],
    }),
    targetField: one(fieldDefinitions, {
      fields: [actionDefinitions.targetFieldDefinitionId],
      references: [fieldDefinitions.id],
    }),
    actionLogs: many(actionLogs),
  }),
);

// ─── Scan Validation Relations ───────────────────────────────────────────────

export const scanValidationsRelations = relations(scanValidations, ({ one }) => ({
  holderType: one(holderTypes, {
    fields: [scanValidations.holderTypeId],
    references: [holderTypes.id],
  }),
  fieldDefinition: one(fieldDefinitions, {
    fields: [scanValidations.fieldDefinitionId],
    references: [fieldDefinitions.id],
  }),
}));

// ─── Action Log Relations ────────────────────────────────────────────────────

export const actionLogsRelations = relations(actionLogs, ({ one }) => ({
  tenant: one(tenants, {
    fields: [actionLogs.tenantId],
    references: [tenants.id],
  }),
  holder: one(holders, {
    fields: [actionLogs.holderId],
    references: [holders.id],
  }),
  /**
   * Nullable relation — only populated for log_type = "action" entries.
   * Scan-only entries have actionDefinitionId = null.
   */
  actionDefinition: one(actionDefinitions, {
    fields: [actionLogs.actionDefinitionId],
    references: [actionDefinitions.id],
  }),
  /** User who executed the action */
  executedByUser: one(user, {
    fields: [actionLogs.executedBy],
    references: [user.id],
  }),
  /**
   * The holder state this row observed. Null for rows written before holder
   * snapshots existed — there is no backfill.
   */
  holderSnapshot: one(holderSnapshots, {
    fields: [actionLogs.holderSnapshotId],
    references: [holderSnapshots.id],
  }),
}));

// ─── Dashboard Settings Relations ────────────────────────────────────────────

export const dashboardSettingsRelations = relations(
  dashboardSettings,
  ({ one }) => ({
    tenant: one(tenants, {
      fields: [dashboardSettings.tenantId],
      references: [tenants.id],
    }),
  }),
);

// ─── Holder Type Summary Fields Relations ───────────────────────────────────────

export const holderTypeSummaryFieldsRelations = relations(
  holderTypeSummaryFields,
  ({ one }) => ({
    tenant: one(tenants, {
      fields: [holderTypeSummaryFields.tenantId],
      references: [tenants.id],
    }),
    holderType: one(holderTypes, {
      fields: [holderTypeSummaryFields.holderTypeId],
      references: [holderTypes.id],
    }),
    fieldDefinition: one(fieldDefinitions, {
      fields: [holderTypeSummaryFields.fieldDefinitionId],
      references: [fieldDefinitions.id],
    }),
  }),
);

// ─── Holder Type Active Zone Fields Relations ───────────────────────────────────

export const holderTypeActiveZoneFieldsRelations = relations(
  holderTypeActiveZoneFields,
  ({ one }) => ({
    tenant: one(tenants, {
      fields: [holderTypeActiveZoneFields.tenantId],
      references: [tenants.id],
    }),
    holderType: one(holderTypes, {
      fields: [holderTypeActiveZoneFields.holderTypeId],
      references: [holderTypes.id],
    }),
    fieldDefinition: one(fieldDefinitions, {
      fields: [holderTypeActiveZoneFields.fieldDefinitionId],
      references: [fieldDefinitions.id],
    }),
  }),
);
