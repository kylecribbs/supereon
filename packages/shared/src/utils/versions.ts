/**
 * Regex for validating semantic version strings (major.minor.patch).
 */
const SEMVER_REGEX = /^(\d+)\.(\d+)\.(\d+)$/;

/**
 * A parsed semantic version triplet.
 */
export interface SemverParts {
  major: number;
  minor: number;
  patch: number;
}

/**
 * Parses a semantic version string into its numeric components.
 *
 * @param version - A semver string in the form "major.minor.patch".
 * @returns An object containing `major`, `minor`, and `patch`.
 * @throws If the version string is not valid semver.
 *
 * @example
 * parseVersion("1.2.3") // => { major: 1, minor: 2, patch: 3 }
 */
export function parseVersion(version: string): SemverParts {
  const match = SEMVER_REGEX.exec(version);
  if (!match) {
    throw new Error(`Invalid semver string: "${version}". Expected format: major.minor.patch (e.g. "1.2.3")`);
  }
  return {
    major: parseInt(match[1]!, 10),
    minor: parseInt(match[2]!, 10),
    patch: parseInt(match[3]!, 10),
  };
}

/**
 * Compares two semantic version strings.
 *
 * @param a - The first semver string.
 * @param b - The second semver string.
 * @returns A negative number if `a < b`, positive if `a > b`, or `0` if equal.
 *
 * @example
 * compareVersions("1.2.3", "2.0.0") // => negative
 * compareVersions("2.0.0", "1.9.9") // => positive
 * compareVersions("1.0.0", "1.0.0") // => 0
 */
export function compareVersions(a: string, b: string): number {
  const va = parseVersion(a);
  const vb = parseVersion(b);

  if (va.major !== vb.major) return va.major - vb.major;
  if (va.minor !== vb.minor) return va.minor - vb.minor;
  return va.patch - vb.patch;
}

/**
 * Checks if version `a` is greater than version `b`.
 *
 * @param a - The first semver string.
 * @param b - The second semver string.
 * @returns `true` if `a > b`.
 */
export function isGreaterThan(a: string, b: string): boolean {
  return compareVersions(a, b) > 0;
}

/**
 * Checks if version `a` is less than version `b`.
 *
 * @param a - The first semver string.
 * @param b - The second semver string.
 * @returns `true` if `a < b`.
 */
export function isLessThan(a: string, b: string): boolean {
  return compareVersions(a, b) < 0;
}

/**
 * Checks if version `a` satisfies a minimum version requirement.
 *
 * @param actual   - The actual version string.
 * @param minimum  - The minimum required version string.
 * @returns `true` if `actual >= minimum`.
 */
export function satisfiesMinimum(actual: string, minimum: string): boolean {
  return compareVersions(actual, minimum) >= 0;
}

/**
 * Coerces a partial or prefixed version string into clean semver if possible.
 * Returns `null` if coercion is not possible.
 *
 * @param version - A version string that may have a "v" prefix or be partial.
 * @returns A normalized semver string, or `null`.
 *
 * @example
 * coerceVersion("v1.2.3") // => "1.2.3"
 * coerceVersion("1.2")    // => null (no patch)
 */
export function coerceVersion(version: string): string | null {
  const cleaned = version.replace(/^v/, "");
  if (SEMVER_REGEX.test(cleaned)) {
    return cleaned;
  }
  return null;
}
