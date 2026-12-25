import { FIELD_ERROR, type FormState } from "./form";
import { AdminApiError } from "./session";

/**
 * What the owner reads when the Core API refuses an environment's name: another
 * one already has it (contract 2.6.0). `readEnvironment` refuses a blank or long
 * name before it is sent. Null for any other failure.
 */
export function nameTaken(error: unknown): FormState | null {
  const refused =
    error instanceof AdminApiError &&
    error.code === "VALIDATION_FAILED" &&
    error.errors?.some((problem) => problem.field === "name");
  return refused
    ? { error: "Já existe um ambiente com esse nome. Use outro.", fieldErrors: { name: FIELD_ERROR } }
    : null;
}
