/**
 * Model Integrity Verification Service.
 *
 * Verifies that a model file has not been tampered with by comparing its
 * SHA-256 hash against the expected hash stored in the model registry.
 *
 * Results are cached with a configurable TTL to avoid recomputing hashes
 * on every request (computing SHA-256 of large model files is expensive).
 *
 * @module services/integrity
 */

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

/**
 * Result of a model integrity check.
 */
export interface IntegrityCheckResult {
  /** The model name that was checked. */
  model: string;
  /** The expected SHA-256 hash from the registry. */
  expectedHash: string;
  /** The computed SHA-256 hash of the model file. */
  actualHash: string;
  /** Whether the expected and actual hashes match. */
  verified: boolean;
  /** When the check was performed. */
  checkedAt: Date;
}

/**
 * Default TTL for cached integrity results (5 minutes).
 */
const DEFAULT_CACHE_TTL = 300_000;

/**
 * Service for verifying model file integrity via SHA-256 hashing.
 *
 * Caches results so that repeated checks for the same model within the
 * TTL window are served from cache without re-reading the file.
 *
 * @example
 * ```typescript
 * const integrity = new IntegrityService();
 * const result = await integrity.verifyModel("gpt-4", "abc123...");
 * if (!result.verified) {
 *   throw new Error("Model integrity check failed!");
 * }
 * ```
 */
export class IntegrityService {
  private cache: Map<string, { result: IntegrityCheckResult; expiresAt: number }> = new Map();
  private readonly cacheTtl: number;

  /**
   * @param cacheTtl - TTL in milliseconds for cached results (default: 5 min).
   */
  constructor(cacheTtl?: number) {
    this.cacheTtl = cacheTtl ?? DEFAULT_CACHE_TTL;
  }

  /**
   * Verify a model's SHA-256 hash against the expected value.
   *
   * If a cached (non-expired) result exists, it is returned immediately
   * without re-reading the model file.
   *
   * @param modelName - The model name (used for caching and error messages).
   * @param expectedHash - The expected SHA-256 hex string.
   * @param modelPath - Optional explicit path to the model file. If not
   *                    provided, a default path is computed from the model
   *                    name.
   * @returns The integrity check result.
   */
  async verifyModel(modelName: string, expectedHash: string, modelPath?: string): Promise<IntegrityCheckResult> {
    // Check cache
    const cached = this.cache.get(modelName);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.result;
    }

    // Compute actual hash
    const path = modelPath ?? `/models/${modelName}.bin`;
    const actualHash = await this.computeHashFromFile(path);

    const verified = actualHash === expectedHash.toLowerCase();

    const result: IntegrityCheckResult = {
      model: modelName,
      expectedHash: expectedHash.toLowerCase(),
      actualHash,
      verified,
      checkedAt: new Date(),
    };

    // Cache the result
    this.cache.set(modelName, {
      result,
      expiresAt: Date.now() + this.cacheTtl,
    });

    // Log verification result
    if (!verified) {
      console.error(
        JSON.stringify({
          level: "error",
          event: "model_integrity_failed",
          message: `Model integrity check failed for '${modelName}'`,
          model: modelName,
          expectedHash: expectedHash.toLowerCase(),
          actualHash,
        }),
      );
    }

    return result;
  }

  /**
   * Compute the SHA-256 hash of a buffer or string.
   *
   * @param data - The data to hash.
   * @returns The hex-encoded SHA-256 hash.
   */
  async computeHash(data: Buffer | string): Promise<string> {
    const hash = createHash("sha256");
    if (typeof data === "string") {
      hash.update(data, "utf-8");
    } else {
      hash.update(data);
    }
    return hash.digest("hex");
  }

  /**
   * Compute the SHA-256 hash of a file on disk.
   *
   * @param filePath - Path to the file.
   * @returns The hex-encoded SHA-256 hash.
   */
  async computeHashFromFile(filePath: string): Promise<string> {
    const content = await readFile(filePath);
    return this.computeHash(content);
  }

  /**
   * Clear the verification cache.
   */
  clearCache(): void {
    this.cache.clear();
  }
}
