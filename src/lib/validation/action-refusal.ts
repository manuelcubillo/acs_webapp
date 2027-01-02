/**
 * Client-side view of an action the server refused but lets an operator
 * authorise.
 *
 * The server answers with this code and a reason. The screen shows the reason
 * in the confirmation modal and, if accepted, retries sending it back in
 * `overrideValidationErrors`: that is how the server knows the operator was
 * told about it.
 */
import type { ScanValidationCheck } from "./scan-validator";
import { ACTION_REFUSAL_LABEL } from "./messages";

/** `ActionResult.code` of a refusal the operator may authorise. */
export const OVERRIDE_REQUIRED_CODE = "OVERRIDE_REQUIRED";

/**
 * Present a refusal reason as a check, the shape the modal lists.
 *
 * @param reason - The server's message, kept verbatim.
 */
export function buildActionRefusalCheck(reason: string): ScanValidationCheck {
  return {
    // Derived from the reason so two different refusals never share a key.
    scanValidationId: `refusal:${reason}`,
    fieldDefinitionId: "",
    fieldLabel: ACTION_REFUSAL_LABEL,
    rule: "action_refusal",
    passed: false,
    severity: "error",
    message: reason,
  };
}
