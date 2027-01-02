/**
 * Unit tests for DAL error classes.
 *
 * Validates error hierarchy, codes, messages, and instanceof checks.
 */

import { describe, it, expect } from "vitest";
import {
  DalError,
  NotFoundError,
  ValidationError,
  ForbiddenOperationError,
  DuplicateCodeError,
} from "../errors";

describe("DalError hierarchy", () => {
  it("NotFoundError extends DalError with code NOT_FOUND", () => {
    const err = new NotFoundError("Holder", "abc-123");
    expect(err).toBeInstanceOf(DalError);
    expect(err).toBeInstanceOf(Error);
    expect(err.code).toBe("NOT_FOUND");
    expect(err.name).toBe("NotFoundError");
    // The shipped message is Spanish — see NotFoundError in `src/lib/dal/errors.ts`.
    // Asserted verbatim because it is user-visible wherever a DAL error surfaces.
    expect(err.message).toBe("Holder no encontrado");
  });

  it("NotFoundError keeps the identifier out of the message and on the error", () => {
    const err = new NotFoundError("Holder", "abc-123");
    expect(err.message).not.toContain("abc-123");
    expect(err.identifier).toBe("abc-123");
  });

  it("NotFoundError names an identifier explicitly marked as public", () => {
    const err = new NotFoundError("Titular", 'código:"RES-001"', { isPublic: true });
    expect(err.message).toBe('Titular no encontrado: código:"RES-001"');
  });

  it("ValidationError extends DalError with code VALIDATION_ERROR", () => {
    const err = new ValidationError("Bad input");
    expect(err).toBeInstanceOf(DalError);
    expect(err.code).toBe("VALIDATION_ERROR");
    expect(err.name).toBe("ValidationError");
  });

  it("ForbiddenOperationError extends DalError with code FORBIDDEN_OPERATION", () => {
    const err = new ForbiddenOperationError("Not allowed");
    expect(err).toBeInstanceOf(DalError);
    expect(err.code).toBe("FORBIDDEN_OPERATION");
    expect(err.name).toBe("ForbiddenOperationError");
  });

  it("DuplicateCodeError names the public code", () => {
    const err = new DuplicateCodeError("RES-001");
    expect(err).toBeInstanceOf(DalError);
    expect(err.code).toBe("DUPLICATE_CODE");
    expect(err.name).toBe("DuplicateCodeError");
    expect(err.message).toBe('Holder code "RES-001" already exists');
  });
});
