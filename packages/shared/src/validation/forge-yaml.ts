import { isValidEnvironment } from "../constants/environments.js";

/**
 * Result of a validation operation.
 */
export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
}

/**
 * A single validation error.
 */
export interface ValidationError {
  path: string;
  message: string;
  code: string;
}

/**
 * A single validation warning.
 */
export interface ValidationWarning {
  path: string;
  message: string;
  code: string;
}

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
 * Validates a full `forge.yaml` configuration object.
 *
 * Performs structural and semantic validation including:
 * - Required top-level fields (`apiVersion`, `kind`, `metadata`, `spec`)
 * - Valid `apiVersion` and `kind` values
 * - Metadata constraints (name format, required fields)
 * - Spec validity (language, framework, impact, environment)
 * - Delegates to sub-validators for dependencies, data, secrets, etc.
 *
 * @param config - The raw parsed YAML object.
 * @returns A `ValidationResult` summarizing all errors and warnings.
 */
export function validateForgeConfig(config: unknown): ValidationResult {
  const result = emptyResult();

  if (config === null || config === undefined || typeof config !== "object") {
    addError(result, "$", "Forge config must be a non-null object", "INVALID_ROOT");
    return result;
  }

  const cfg = config as Record<string, unknown>;

  // --- apiVersion ---
  if (cfg.apiVersion === undefined) {
    addError(result, "apiVersion", "apiVersion is required", "MISSING_FIELD");
  } else if (cfg.apiVersion !== "forge.sh/v1") {
    addError(result, "apiVersion", `Unsupported apiVersion: ${String(cfg.apiVersion)}. Must be "forge.sh/v1"`, "INVALID_API_VERSION");
  }

  // --- kind ---
  if (cfg.kind === undefined) {
    addError(result, "kind", "kind is required", "MISSING_FIELD");
  } else if (cfg.kind !== "App") {
    addError(result, "kind", `Unsupported kind: ${String(cfg.kind)}. Must be "App"`, "INVALID_KIND");
  }

  // --- metadata ---
  if (cfg.metadata === undefined || typeof cfg.metadata !== "object") {
    addError(result, "metadata", "metadata must be a non-null object", "MISSING_FIELD");
  } else {
    const meta = cfg.metadata as Record<string, unknown>;
    if (!meta.name || typeof meta.name !== "string") {
      addError(result, "metadata.name", "metadata.name is required and must be a string", "MISSING_FIELD");
    } else if (meta.name.length > 63) {
      addError(result, "metadata.name", "metadata.name must be at most 63 characters", "INVALID_NAME_LENGTH");
    } else if (!/^[a-z]([a-z0-9-]*[a-z0-9])?$/.test(meta.name)) {
      addError(result, "metadata.name", "metadata.name must be DNS-safe (lowercase alphanumeric and hyphens)", "INVALID_NAME_FORMAT");
    }
    if (!meta.version || typeof meta.version !== "string") {
      addError(result, "metadata.version", "metadata.version is required and must be a string", "MISSING_FIELD");
    }
  }

  // --- spec ---
  if (cfg.spec === undefined || typeof cfg.spec !== "object") {
    addError(result, "spec", "spec must be a non-null object", "MISSING_FIELD");
    return result;
  }

  const spec = cfg.spec as Record<string, unknown>;

  // --- spec.language ---
  const validLanguages = ["nodejs", "python", "go"];
  if (!spec.language || typeof spec.language !== "string") {
    addError(result, "spec.language", "spec.language is required", "MISSING_FIELD");
  } else if (!validLanguages.includes(spec.language)) {
    addError(result, "spec.language", `Unsupported language "${spec.language}". Must be one of: ${validLanguages.join(", ")}`, "INVALID_LANGUAGE");
  }

  // --- spec.framework ---
  const validFrameworks = ["fastapi", "express", "fastify", "gin", "generic"];
  if (!spec.framework || typeof spec.framework !== "string") {
    addError(result, "spec.framework", "spec.framework is required", "MISSING_FIELD");
  } else if (!validFrameworks.includes(spec.framework)) {
    addError(result, "spec.framework", `Unsupported framework "${spec.framework}". Must be one of: ${validFrameworks.join(", ")}`, "INVALID_FRAMEWORK");
  }

  // --- spec.impact ---
  const validImpacts = ["low", "moderate", "high"];
  if (!spec.impact || typeof spec.impact !== "string") {
    addError(result, "spec.impact", "spec.impact is required", "MISSING_FIELD");
  } else if (!validImpacts.includes(spec.impact)) {
    addError(result, "spec.impact", `Unsupported impact level "${spec.impact}". Must be one of: ${validImpacts.join(", ")}`, "INVALID_IMPACT");
  }

  // --- spec.environment ---
  if (!spec.environment || typeof spec.environment !== "string") {
    addError(result, "spec.environment", "spec.environment is required", "MISSING_FIELD");
  } else if (!isValidEnvironment(spec.environment)) {
    addError(result, "spec.environment", `Invalid environment "${spec.environment}". Must be one of: dev, staging, production`, "INVALID_ENVIRONMENT");
  }

  // --- spec.dependencies ---
  if (spec.dependencies !== undefined) {
    if (!Array.isArray(spec.dependencies)) {
      addError(result, "spec.dependencies", "spec.dependencies must be an array", "INVALID_TYPE");
    } else {
      const depResult = validateDependencies(spec.dependencies);
      result.valid = result.valid && depResult.valid;
      result.errors.push(...depResult.errors);
      result.warnings.push(...depResult.warnings);
    }
  }

  // --- spec.resources ---
  if (spec.resources === undefined || typeof spec.resources !== "object") {
    addError(result, "spec.resources", "spec.resources is required and must be an object", "MISSING_FIELD");
  } else {
    const res = spec.resources as Record<string, unknown>;
    if (!res.cpu || typeof res.cpu !== "string") {
      addError(result, "spec.resources.cpu", "spec.resources.cpu is required and must be a string (e.g. '2')", "MISSING_FIELD");
    }
    if (!res.memory || typeof res.memory !== "string") {
      addError(result, "spec.resources.memory", "spec.resources.memory is required and must be a string (e.g. '4Gi')", "MISSING_FIELD");
    }
  }

  // --- spec.networking ---
  if (spec.networking !== undefined) {
    if (typeof spec.networking !== "object") {
      addError(result, "spec.networking", "spec.networking must be an object", "INVALID_TYPE");
    } else {
      const net = spec.networking as Record<string, unknown>;
      if (net.ingress !== undefined && typeof net.ingress !== "boolean") {
        addError(result, "spec.networking.ingress", "spec.networking.ingress must be a boolean", "INVALID_TYPE");
      }
    }
  }

  return result;
}

/**
 * Validates a list of dependency declarations.
 *
 * Checks that each dependency has a valid name, and warns
 * on unapproved dependencies.
 *
 * @param deps - Array of dependency objects.
 * @returns A `ValidationResult` summarizing all errors and warnings.
 */
export function validateDependencies(deps: unknown[]): ValidationResult {
  const result = emptyResult();

  if (!Array.isArray(deps)) {
    addError(result, "$", "Dependencies must be an array", "INVALID_TYPE");
    return result;
  }

  for (let i = 0; i < deps.length; i++) {
    const dep = deps[i];
    const prefix = `spec.dependencies[${i}]`;

    if (dep === null || dep === undefined || typeof dep !== "object") {
      addError(result, prefix, "Each dependency must be a non-null object", "INVALID_TYPE");
      continue;
    }

    const d = dep as Record<string, unknown>;

    if (!d.name || typeof d.name !== "string") {
      addError(result, `${prefix}.name`, "Dependency name is required and must be a string", "MISSING_FIELD");
    }

    if (d.approved === false) {
      addWarning(result, `${prefix}.approved`, `Dependency "${String(d.name)}" is not approved`, "UNAPPROVED_DEPENDENCY");
    }
  }

  return result;
}
