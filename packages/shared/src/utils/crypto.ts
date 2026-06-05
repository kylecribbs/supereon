import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Computes the SHA-256 hex digest of the given data.
 *
 * @param data - A string or Buffer to hash.
 * @returns A promise that resolves to the lowercase hex-encoded SHA-256 hash.
 *
 * @example
 * const hash = await sha256Hash("hello world");
 * // => "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9"
 */
export async function sha256Hash(data: string | Buffer): Promise<string> {
  const hash = createHash("sha256");
  hash.update(data);
  return hash.digest("hex");
}

/**
 * Verifies that the SHA-256 hash of the given data matches the expected hash.
 *
 * Uses timing-safe comparison to prevent timing attacks.
 *
 * @param data         - The data to hash and compare.
 * @param expectedHash - The expected hex-encoded SHA-256 hash.
 * @returns A promise that resolves to `true` if the hashes match, `false` otherwise.
 *
 * @example
 * const valid = await verifyHash("hello world", "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9");
 * // => true
 */
export async function verifyHash(data: string | Buffer, expectedHash: string): Promise<boolean> {
  const actualHash = await sha256Hash(data);
  if (actualHash.length !== expectedHash.length) {
    return false;
  }

  // Timing-safe comparison
  const bufA = Buffer.from(actualHash, "hex");
  const bufB = Buffer.from(expectedHash, "hex");

  if (bufA.length !== bufB.length) {
    return false;
  }

  return timingSafeEqual(bufA, bufB);
}

/**
 * Computes the SHA-256 hash of a file fetched from a URL.
 *
 * @param url - The URL of the file to hash.
 * @returns A promise resolving to the hex-encoded SHA-256 hash.
 */
export async function sha256HashUrl(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch URL for hashing: ${response.status} ${response.statusText}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  return sha256Hash(buffer);
}
