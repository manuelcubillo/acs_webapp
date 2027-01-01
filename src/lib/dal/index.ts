/**
 * Data Access Layer - Barrel Export
 *
 * Re-exports every DAL module so consumers can import from "@/lib/dal".
 *
 * Usage:
 *   import { createHolder, getHolderByCode, NotFoundError } from "@/lib/dal";
 */

export * from "./errors";
export * from "./types";
export * from "./scopes";
export * from "./tenants";
export * from "./holder-types";
export * from "./field-definitions";
export * from "./field-values";
export * from "./holders";
export * from "./credentials";
export * from "./actions";
export * from "./members";
export * from "./invitations";
export * from "./scan-validations";
export * from "./dashboard-settings";
export * from "./active-holder-zone-fields";
export * from "./activity-feed";
export * from "./action-history";
export * from "./common-fields";
export * from "./presence";
export * from "./card-designs";
export * from "./tenant-scope";
