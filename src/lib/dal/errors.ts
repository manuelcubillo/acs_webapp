/**
 * DAL Error Classes
 *
 * Custom error hierarchy for the data access layer.
 * Each error carries a machine-readable `code` for programmatic handling
 * and a human-readable `message`.
 *
 * `message` reaches the browser: `actionHandler` and `routeHandler` return it as
 * is. Never interpolate an internal identifier (a row id, a tenant id, a user
 * id, a token) in it; only public ones, such as a holder's code.
 */

/** Base class for all DAL errors. */
export class DalError extends Error {
  constructor(
    message: string,
    public readonly code: string,
  ) {
    super(message);
    this.name = "DalError";
  }
}

/**
 * Entity not found in the database.
 *
 * The identifier that was looked up stays out of `message` and is kept in
 * `identifier` for server-side logs. Pass `isPublic: true` only when it is
 * something the user already knows, such as the code they typed or scanned.
 */
export class NotFoundError extends DalError {
  constructor(
    entity: string,
    public readonly identifier: string,
    { isPublic = false }: { isPublic?: boolean } = {},
  ) {
    super(
      isPublic ? `${entity} no encontrado: ${identifier}` : `${entity} no encontrado`,
      "NOT_FOUND",
    );
    this.name = "NotFoundError";
  }
}

/** Input data failed business-rule validation. */
export class ValidationError extends DalError {
  constructor(message: string) {
    super(message, "VALIDATION_ERROR");
    this.name = "ValidationError";
  }
}

/** The operation is not allowed given the current state. */
export class ForbiddenOperationError extends DalError {
  constructor(message: string) {
    super(message, "FORBIDDEN_OPERATION");
    this.name = "ForbiddenOperationError";
  }
}

/**
 * The tenant's action strategy refused the execution; nothing was written.
 *
 * `overridable` tells whether an operator may authorise it, and decides the
 * code: `OVERRIDE_REQUIRED` makes the client ask for confirmation.
 */
export class ActionRefusedError extends DalError {
  constructor(
    reason: string,
    public readonly overridable: boolean,
  ) {
    super(reason, overridable ? "OVERRIDE_REQUIRED" : "ACTION_BLOCKED");
    this.name = "ActionRefusedError";
  }
}

/** A holder code already exists within the same tenant. */
export class DuplicateCodeError extends DalError {
  constructor(code: string) {
    super(`Holder code "${code}" already exists`, "DUPLICATE_CODE");
    this.name = "DuplicateCodeError";
  }
}
