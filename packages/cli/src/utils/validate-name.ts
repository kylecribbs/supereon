/**
 * Validates that a name is DNS-safe (lowercase alphanumeric and hyphens).
 *
 * Rules:
 * - Must start with a lowercase letter
 * - May contain lowercase letters, digits, and hyphens
 * - Must end with a lowercase letter or digit
 * - Maximum 63 characters
 *
 * @param name - The name to validate.
 * @returns `true` if the name is valid.
 */
export function validateDnsName(name: string): boolean {
  return /^[a-z]([a-z0-9-]*[a-z0-9])?$/.test(name) && name.length <= 63;
}

/**
 * Returns a user-friendly error message if the name is invalid.
 *
 * @param name - The name to validate.
 * @returns An error message string, or `null` if valid.
 */
export function getDnsNameError(name: string): string | null {
  if (!name || name.length === 0) {
    return "Name is required";
  }
  if (name.length > 63) {
    return "Name must be at most 63 characters";
  }
  if (!/^[a-z]/.test(name)) {
    return "Name must start with a lowercase letter";
  }
  if (!/^[a-z]([a-z0-9-]*[a-z0-9])?$/.test(name)) {
    return "Name must only contain lowercase letters, digits, and hyphens, and must not end with a hyphen";
  }
  return null;
}
