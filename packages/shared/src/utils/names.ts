import type { Environment } from "../types/config.js";

/**
 * Sanitizes a string to be a valid Kubernetes resource name.
 *
 * Rules applied:
 * - Lowercased
 * - Only alphanumeric characters and hyphens allowed
 * - Must start with an alphabetic character
 * - Must end with an alphanumeric character
 * - Truncated to 63 characters (K8s max)
 *
 * @param name - The input string to sanitize.
 * @returns A DNS-safe, lowercased name suitable for Kubernetes resources.
 *
 * @example
 * sanitizeK8sName("My_App_v1.0") // => "my-app-v10"
 * sanitizeK8sName("---hello---") // => "hello"
 */
export function sanitizeK8sName(name: string): string {
  let result = name
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-") // Replace non-alphanumeric (except hyphens) with hyphens
    .replace(/-+/g, "-")          // Collapse consecutive hyphens
    .replace(/^-+/, "")           // Remove leading hyphens
    .replace(/-+$/, "");          // Remove trailing hyphens

  // Must start with alphabetic — prepend "app-" if it starts with a digit
  if (/^[0-9]/.test(result)) {
    result = `app-${result}`;
  }

  // Truncate to 63 chars, careful not to leave trailing hyphen
  if (result.length > 63) {
    result = result.slice(0, 63).replace(/-+$/, "");
  }

  return result;
}

/**
 * Generates a Kubernetes namespace name for an application in an environment.
 *
 * Format: `{app-name}-{env}`
 *
 * @param appName - The application name.
 * @param env     - The target environment.
 * @returns A DNS-safe namespace name.
 *
 * @example
 * generateNamespaceName("my-app", "staging") // => "my-app-staging"
 */
export function generateNamespaceName(appName: string, env: Environment): string {
  return sanitizeK8sName(`${appName}-${env}`);
}

/**
 * Generates a Kubernetes service name for an application.
 *
 * @param appName - The application name.
 * @returns A DNS-safe service name.
 *
 * @example
 * generateServiceName("my-app") // => "my-app"
 */
export function generateServiceName(appName: string): string {
  return sanitizeK8sName(appName);
}

/**
 * Generates a Kubernetes deployment name for an application in an environment.
 *
 * @param appName - The application name.
 * @param env     - The target environment.
 * @returns A DNS-safe deployment name.
 *
 * @example
 * generateDeploymentName("my-app", "production") // => "my-app-production"
 */
export function generateDeploymentName(appName: string, env: Environment): string {
  return sanitizeK8sName(`${appName}-${env}`);
}

/**
 * Generates a label value safe for Kubernetes metadata labels.
 *
 * K8s labels allow alphanumerics, dots, hyphens, and underscores (max 63 chars).
 *
 * @param value - The raw value.
 * @returns A sanitized label value.
 */
export function sanitizeLabelValue(value: string): string {
  // Replace underscores with hyphens first, then strip invalid chars
  const sanitized = value
    .toLowerCase()
    .replace(/_/g, "-")
    .replace(/[^a-z0-9.-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[.-]+/, "")
    .replace(/[.-]+$/, "")
    .slice(0, 63)
    .replace(/[.-]+$/, "");

  // Return a fallback if everything was stripped
  return sanitized || "unnamed";
}
