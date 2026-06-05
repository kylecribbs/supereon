import type { ValidationResult } from "./forge-yaml.js";
import { isValidEnvironment } from "../constants/environments.js";

/**
 * Valid operators allowed in ABAC conditions.
 */
const VALID_OPERATORS = ["eq", "ne", "in", "gte", "lte", "contains"];

/**
 * Valid effect values for an ABAC rule.
 */
const VALID_EFFECTS = ["allow", "deny"];

/**
 * Creates an empty (valid) validation result.
 *
 * @returns A `ValidationResult` with no errors or warnings.
 */
function emptyResult(): ValidationResult {
  return { valid: true, errors: [], warnings: [] };
}

/**
 * Adds an error to a validation result and marks it invalid.
 *
 * @param result - The result to mutate.
 * @param path  - The field path that failed.
 * @param message - Human-readable error message.
 * @param code  - Machine-readable error code.
 */
function addError(result: ValidationResult, path: string, message: string, code: string): void {
  result.valid = false;
  result.errors.push({ path, message, code });
}

/**
 * Adds a warning to a validation result (does not invalidate).
 *
 * @param result - The result to mutate.
 * @param path  - The field path.
 * @param message - Human-readable warning message.
 * @param code  - Machine-readable warning code.
 */
function addWarning(result: ValidationResult, path: string, message: string, code: string): void {
  result.warnings.push({ path, message, code });
}

/**
 * Validates an ABAC policy configuration object.
 *
 * Checks:
 * - Required top-level fields (`id`, `name`, `description`, `rules`)
 * - Environment references are valid
 * - Each rule has an action, resource, effect, and conditions
 * - Each condition has a valid operator and value
 *
 * @param policy - The raw parsed ABAC policy object.
 * @returns A `ValidationResult` summarizing all errors and warnings.
 */
export function validateABACPolicy(policy: unknown): ValidationResult {
  const result = emptyResult();

  if (policy === null || policy === undefined || typeof policy !== "object") {
    addError(result, "$", "ABAC policy must be a non-null object", "INVALID_ROOT");
    return result;
  }

  const p = policy as Record<string, unknown>;

  // --- id ---
  if (!p.id || typeof p.id !== "string") {
    addError(result, "id", "Policy id is required and must be a string", "MISSING_FIELD");
  }

  // --- name ---
  if (!p.name || typeof p.name !== "string") {
    addError(result, "name", "Policy name is required and must be a string", "MISSING_FIELD");
  }

  // --- description ---
  if (!p.description || typeof p.description !== "string") {
    addError(result, "description", "Policy description is required and must be a string", "MISSING_FIELD");
  }

  // --- environment ---
  if (p.environment !== undefined) {
    if (!Array.isArray(p.environment)) {
      addError(result, "environment", "Policy environment must be an array of environment names", "INVALID_TYPE");
    } else {
      for (let i = 0; i < p.environment.length; i++) {
        if (typeof p.environment[i] !== "string" || !isValidEnvironment(p.environment[i] as string)) {
          addError(result, `environment[${i}]`, `Invalid environment "${String(p.environment[i])}"`, "INVALID_ENVIRONMENT");
        }
      }
    }
  }

  // --- rules ---
  if (!Array.isArray(p.rules)) {
    addError(result, "rules", "Policy rules must be a non-empty array", "MISSING_FIELD");
    return result;
  }

  if (p.rules.length === 0) {
    addWarning(result, "rules", "Policy has zero rules — it will have no effect", "EMPTY_RULES");
  }

  for (let i = 0; i < p.rules.length; i++) {
    const rule = p.rules[i] as Record<string, unknown> | undefined;
    const rulePath = `rules[${i}]`;

    if (rule === null || rule === undefined || typeof rule !== "object") {
      addError(result, rulePath, "Each rule must be a non-null object", "INVALID_TYPE");
      continue;
    }

    // --- rule.action ---
    if (!rule.action || typeof rule.action !== "string") {
      addError(result, `${rulePath}.action`, "Rule action is required and must be a string", "MISSING_FIELD");
    }

    // --- rule.resource ---
    if (!rule.resource || typeof rule.resource !== "string") {
      addError(result, `${rulePath}.resource`, "Rule resource is required and must be a string", "MISSING_FIELD");
    }

    // --- rule.effect ---
    if (!rule.effect || typeof rule.effect !== "string") {
      addError(result, `${rulePath}.effect`, "Rule effect is required and must be a string", "MISSING_FIELD");
    } else if (!VALID_EFFECTS.includes(rule.effect)) {
      addError(result, `${rulePath}.effect`, `Invalid effect "${rule.effect}". Must be "allow" or "deny"`, "INVALID_EFFECT");
    }

    // --- rule.conditions ---
    if (rule.conditions === undefined || !Array.isArray(rule.conditions)) {
      addError(result, `${rulePath}.conditions`, "Rule conditions must be an array", "MISSING_FIELD");
      continue;
    }

    for (let j = 0; j < rule.conditions.length; j++) {
      const cond = rule.conditions[j] as Record<string, unknown> | undefined;
      const condPath = `${rulePath}.conditions[${j}]`;

      if (cond === null || cond === undefined || typeof cond !== "object") {
        addError(result, condPath, "Each condition must be a non-null object", "INVALID_TYPE");
        continue;
      }

      // --- condition.attribute ---
      if (!cond.attribute || typeof cond.attribute !== "string") {
        addError(result, `${condPath}.attribute`, "Condition attribute is required and must be a string", "MISSING_FIELD");
      }

      // --- condition.operator ---
      if (!cond.operator || typeof cond.operator !== "string") {
        addError(result, `${condPath}.operator`, "Condition operator is required and must be a string", "MISSING_FIELD");
      } else if (!VALID_OPERATORS.includes(cond.operator)) {
        addError(
          result,
          `${condPath}.operator`,
          `Invalid operator "${cond.operator}". Must be one of: ${VALID_OPERATORS.join(", ")}`,
          "INVALID_OPERATOR",
        );
      }

      // --- condition.value ---
      if (cond.value === undefined || cond.value === null) {
        addError(result, `${condPath}.value`, "Condition value is required", "MISSING_FIELD");
      }
    }
  }

  return result;
}
