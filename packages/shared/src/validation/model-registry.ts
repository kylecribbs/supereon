import type { ValidationResult } from "./forge-yaml.js";
import { isValidEnvironment } from "../constants/environments.js";
import { PROVIDERS } from "../constants/providers.js";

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
 * Validates a model registry configuration object.
 *
 * Checks:
 * - Required top-level fields (`apiVersion`, `kind`, `spec`)
 * - Valid `apiVersion` and `kind` values
 * - Environment keys are valid
 * - Each model entry has a name and a recognized provider
 * - Rate limits are positive (when set)
 *
 * @param registry - The raw parsed model registry object.
 * @returns A `ValidationResult` summarizing all errors and warnings.
 */
export function validateModelRegistry(registry: unknown): ValidationResult {
  const result = emptyResult();

  if (registry === null || registry === undefined || typeof registry !== "object") {
    addError(result, "$", "Model registry must be a non-null object", "INVALID_ROOT");
    return result;
  }

  const reg = registry as Record<string, unknown>;

  // --- apiVersion ---
  if (reg.apiVersion === undefined) {
    addError(result, "apiVersion", "apiVersion is required", "MISSING_FIELD");
  } else if (reg.apiVersion !== "forge.sh/v1") {
    addError(result, "apiVersion", `Unsupported apiVersion: ${String(reg.apiVersion)}. Must be "forge.sh/v1"`, "INVALID_API_VERSION");
  }

  // --- kind ---
  if (reg.kind === undefined) {
    addError(result, "kind", "kind is required", "MISSING_FIELD");
  } else if (reg.kind !== "ModelRegistry") {
    addError(result, "kind", `Unsupported kind: ${String(reg.kind)}. Must be "ModelRegistry"`, "INVALID_KIND");
  }

  // --- spec ---
  if (reg.spec === undefined || typeof reg.spec !== "object") {
    addError(result, "spec", "spec must be a non-null object", "MISSING_FIELD");
    return result;
  }

  const spec = reg.spec as Record<string, unknown>;

  // --- spec.environments ---
  if (spec.environments === undefined || typeof spec.environments !== "object") {
    addError(result, "spec.environments", "spec.environments is required and must be an object", "MISSING_FIELD");
    return result;
  }

  const environments = spec.environments as Record<string, unknown>;

  for (const [envKey, envVal] of Object.entries(environments)) {
    const envPath = `spec.environments.${envKey}`;

    if (!isValidEnvironment(envKey)) {
      addError(result, envPath, `Invalid environment key "${envKey}". Must be one of: dev, staging, production`, "INVALID_ENVIRONMENT");
      continue;
    }

    if (envVal === null || typeof envVal !== "object") {
      addError(result, envPath, `Environment "${envKey}" must be an object with a "models" array`, "INVALID_TYPE");
      continue;
    }

    const envObj = envVal as Record<string, unknown>;

    if (!Array.isArray(envObj.models)) {
      addError(result, `${envPath}.models`, `"models" must be an array for environment "${envKey}"`, "MISSING_FIELD");
      continue;
    }

    for (let i = 0; i < envObj.models.length; i++) {
      const model = envObj.models[i] as Record<string, unknown> | undefined;
      const modelPath = `${envPath}.models[${i}]`;

      if (model === null || model === undefined || typeof model !== "object") {
        addError(result, modelPath, "Each model entry must be a non-null object", "INVALID_TYPE");
        continue;
      }

      // --- model.name ---
      if (!model.name || typeof model.name !== "string") {
        addError(result, `${modelPath}.name`, "Model name is required and must be a string", "MISSING_FIELD");
      }

      // --- model.provider ---
      if (!model.provider || typeof model.provider !== "string") {
        addError(result, `${modelPath}.provider`, "Model provider is required and must be a string", "MISSING_FIELD");
      } else if (!(model.provider in PROVIDERS)) {
        addWarning(
          result,
          `${modelPath}.provider`,
          `Unrecognized provider "${model.provider}". Known providers: ${Object.keys(PROVIDERS).join(", ")}`,
          "UNKNOWN_PROVIDER",
        );
      }

      // --- model.enabled ---
      if (model.enabled !== undefined && typeof model.enabled !== "boolean") {
        addError(result, `${modelPath}.enabled`, "Model enabled flag must be a boolean", "INVALID_TYPE");
      }

      // --- model.rateLimit ---
      if (model.rateLimit !== undefined) {
        if (typeof model.rateLimit !== "number" || model.rateLimit <= 0) {
          addError(result, `${modelPath}.rateLimit`, "rateLimit must be a positive number", "INVALID_RATE_LIMIT");
        }
      }

      // --- model.costPerTokenInput / costPerTokenOutput ---
      for (const costField of ["costPerTokenInput", "costPerTokenOutput"] as const) {
        if (model[costField] !== undefined) {
          if (typeof model[costField] !== "number" || model[costField] < 0) {
            addError(result, `${modelPath}.${costField}`, `${costField} must be a non-negative number`, "INVALID_COST");
          }
        }
      }
    }
  }

  return result;
}
