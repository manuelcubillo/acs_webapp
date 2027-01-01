/**
 * Unit tests for the validation-rule payload accepted by the holder-type actions.
 *
 * A rule whose input was cleared is stored without a `value` key, and the field
 * editor sends it back untouched on the next save. The action must accept it,
 * otherwise the whole field becomes impossible to save.
 *
 * The session guards and the DAL are mocked: only the Zod boundary is tested.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const dal = vi.hoisted(() => ({ updateFieldDefinition: vi.fn() }));

vi.mock("@/lib/api", async () => {
  // Real error normalisation, without loading the session guards.
  const { actionHandler } = await vi.importActual<
    typeof import("@/lib/api/response")
  >("@/lib/api/response");
  const guard = async () => ({ tenantId: "tenant-1", userId: "user-1" });
  return { actionHandler, requireOperator: guard, requireMaster: guard };
});
vi.mock("@/lib/dal", () => dal);
vi.mock("@/lib/server/presence/provisioning", () => ({}));

import { updateFieldDefinitionAction } from "@/lib/actions/holder-types";

const FIELD_ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";

describe("updateFieldDefinitionAction — validation rules", () => {
  beforeEach(() => {
    dal.updateFieldDefinition.mockReset().mockResolvedValue({ id: FIELD_ID });
  });

  it("accepts a stored rule that has no value key", async () => {
    const validationRules = { rules: [{ rule: "minLength" }] };

    const result = await updateFieldDefinitionAction(FIELD_ID, { validationRules });

    expect(result.success).toBe(true);
    expect(dal.updateFieldDefinition).toHaveBeenCalledWith(FIELD_ID, "tenant-1", {
      validationRules,
    });
  });

  it("still rejects a rule without its identifier", async () => {
    const result = await updateFieldDefinitionAction(FIELD_ID, {
      validationRules: { rules: [{ value: 3 }] },
    });

    expect(result.success).toBe(false);
    expect(dal.updateFieldDefinition).not.toHaveBeenCalled();
  });
});
