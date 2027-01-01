/**
 * Data Access Layer - Barrel Export
 *
 * Re-exports every DAL module so consumers can import from "@/lib/dal".
 *
 * Usage:
 *   import { createCard, getCardByCode, NotFoundError } from "@/lib/dal";
 */

export * from "./errors";
export * from "./types";
export * from "./scopes";
export * from "./tenants";
export * from "./card-types";
export * from "./field-definitions";
export * from "./field-values";
export * from "./cards";
export * from "./actions";
export * from "./members";
export * from "./invitations";
export * from "./scan-validations";
export * from "./dashboard-settings";
export * from "./active-card-zone-fields";
export * from "./activity-feed";
export * from "./action-history";
export * from "./common-fields";
export * from "./presence";
export * from "./card-designs";
export * from "./tenant-scope";
