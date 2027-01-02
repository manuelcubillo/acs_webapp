/**
 * Unit tests for toPublicErrorMessage: which error texts may reach a browser.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ForbiddenOperationError, ValidationError } from "@/lib/dal/errors";
import { LifecycleBlockedError } from "../errors";
import { toPublicErrorMessage, UNEXPECTED_ERROR_MESSAGE } from "../public-error-message";

describe("toPublicErrorMessage", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("passes through the message of typed application and DAL errors", () => {
    expect(toPublicErrorMessage(new ValidationError("Saldo inválido"))).toBe("Saldo inválido");
    expect(toPublicErrorMessage(new ForbiddenOperationError("No permitido"))).toBe("No permitido");
    expect(toPublicErrorMessage(new LifecycleBlockedError("Titular inactivo"))).toBe(
      "Titular inactivo",
    );
    expect(console.error).not.toHaveBeenCalled();
  });

  it("hides and logs an untyped error, whose text can carry SQL and row ids", () => {
    const err = new Error("Failed query: update field_values … params: 7f1c-uuid");

    expect(toPublicErrorMessage(err)).toBe(UNEXPECTED_ERROR_MESSAGE);
    expect(console.error).toHaveBeenCalledWith(expect.any(String), err);
  });

  it("hides a thrown value that is not an Error", () => {
    expect(toPublicErrorMessage("raw")).toBe(UNEXPECTED_ERROR_MESSAGE);
  });
});
