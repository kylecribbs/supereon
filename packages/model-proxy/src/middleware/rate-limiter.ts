/**
 * Token-bucket rate limiter middleware.
 *
 * Provides per-app (by K8s service account), per-model rate limiting using
 * an in-memory token bucket algorithm. Each unique `serviceAccount:model`
 * pair gets its own bucket with configurable capacity and refill rate.
 *
 * Limits are loaded from the model registry configuration at startup.
 *
 * ## PostgreSQL backend
 *
 * Set `RATE_LIMIT_BACKEND=postgres` (requires `AUDIT_DB_URL`) to persist
 * rate limit state to the `model_proxy_rate_limits` table. In this mode:
 * - In-memory cache is used as primary for low-latency reads
 * - Every `record()` call persists the updated token count to PG
 * - State is loaded from PG on startup
 *
 * When `RATE_LIMIT_BACKEND=memory` (default), only in-memory storage is used.
 *
 * @module middleware/rate-limiter
 */

import { getPool, isPostgresConfigured, initializeSchema } from "../services/database.js";

/**
 * A single token bucket instance.
 */
interface TokenBucket {
  /** Current number of tokens available. */
  tokens: number;
  /** Maximum capacity of the bucket (burst limit). */
  capacity: number;
  /** Tokens added per second (refill rate). */
  refillRate: number;
  /** Timestamp (epoch ms) of the last token refill. */
  lastRefill: number;
}

/**
 * Rate limiter configuration for a single model.
 */
export interface RateLimitConfig {
  /** Maximum burst capacity (defaults to model's rateLimit value). */
  capacity: number;
  /** Refill rate in tokens per second (defaults to model's rateLimit / 60). */
  refillRate: number;
}

/**
 * Result of a rate limit check.
 */
export interface RateLimitResult {
  /** Whether the request is allowed. */
  allowed: boolean;
  /** Number of seconds to wait before retrying (only set when denied). */
  retryAfter?: number;
  /** Remaining tokens in the bucket (only set when allowed). */
  remaining?: number;
}

/**
 * Rate limiter backend type.
 * - "memory": in-memory only (default)
 * - "postgres": persist state to PostgreSQL
 */
export type RateLimitBackend = "memory" | "postgres";

/**
 * Get the configured rate limit backend from the environment.
 */
function getBackend(): RateLimitBackend {
  const backend = (process.env.RATE_LIMIT_BACKEND ?? "memory").toLowerCase();
  if (backend === "postgres") return "postgres";
  return "memory";
}

/**
 * Token bucket rate limiter with optional PostgreSQL persistence.
 *
 * Thread-safe within a single Node.js process. When using the "postgres"
 * backend, state is durable across restarts and replicas.
 *
 * @example
 * ```typescript
 * const limiter = new RateLimiter();
 * limiter.setLimit("my-app:gpt-4", { capacity: 10, refillRate: 1 });
 *
 * const result = limiter.check("my-app", "gpt-4");
 * if (result.allowed) {
 *   limiter.record("my-app", "gpt-4");
 *   // process request...
 * }
 * ```
 */
export class RateLimiter {
  /** Map of composite key (`serviceAccount:model`) → token bucket. */
  private buckets: Map<string, TokenBucket> = new Map();
  /** The configured backend. */
  private readonly backend: RateLimitBackend;
  /** Whether PG schema has been initialized. */
  private pgReady = false;

  constructor() {
    this.backend = getBackend();
  }

  /**
   * Configure or update the rate limit for a specific app+model combination.
   *
   * @param key - Composite key in the form `serviceAccount:model`.
   * @param config - Rate limit configuration.
   */
  setLimit(key: string, config: RateLimitConfig): void {
    const now = Date.now();
    this.buckets.set(key, {
      tokens: config.capacity,
      capacity: config.capacity,
      refillRate: config.refillRate,
      lastRefill: now,
    });

    // Persist to PG immediately if using postgres backend
    if (this.backend === "postgres") {
      this.persistBucketToDb(key, config.capacity, now).catch(() => {
        // Non-critical — will be retried on record()
      });
    }
  }

  /**
   * Remove a rate limit bucket (e.g., when a model is disabled).
   *
   * @param key - Composite key to remove.
   */
  removeLimit(key: string): void {
    this.buckets.delete(key);

    if (this.backend === "postgres") {
      this.deleteBucketFromDb(key).catch(() => {
        // Non-critical
      });
    }
  }

  /**
   * Check whether a request is allowed under the current rate limits.
   *
   * Automatically refills tokens based on elapsed time since last refill.
   * If no rate limit is configured for the given key, returns allowed.
   *
   * @param serviceAccount - The K8s service account making the request.
   * @param model - The target model name.
   * @returns Rate limit result with allowance status.
   */
  check(serviceAccount: string, model: string): RateLimitResult {
    const key = `${serviceAccount}:${model}`;
    const bucket = this.buckets.get(key);

    // No limit configured — allow
    if (!bucket) {
      return { allowed: true };
    }

    this.refillBucket(bucket);

    if (bucket.tokens >= 1) {
      return {
        allowed: true,
        remaining: Math.floor(bucket.tokens),
      };
    }

    // Calculate retry-after based on refill rate
    const deficit = 1 - bucket.tokens;
    const retryAfter = Math.ceil(deficit / bucket.refillRate);

    return {
      allowed: false,
      retryAfter,
    };
  }

  /**
   * Record that a request was processed, consuming one token from the bucket.
   *
   * When using the "postgres" backend, the updated token count is also
   * persisted to PostgreSQL.
   *
   * @param serviceAccount - The K8s service account.
   * @param model - The target model name.
   */
  record(serviceAccount: string, model: string): void {
    const key = `${serviceAccount}:${model}`;
    const bucket = this.buckets.get(key);

    if (bucket) {
      this.refillBucket(bucket);
      if (bucket.tokens >= 1) {
        bucket.tokens -= 1;
      }

      // Persist to PG if using postgres backend
      if (this.backend === "postgres") {
        this.persistBucketToDb(key, bucket.tokens, bucket.lastRefill).catch(() => {
          // Non-critical — in-memory state is still correct
        });
      }
    }
  }

  /**
   * Get the current bucket state for monitoring/debugging.
   *
   * @param key - Composite key.
   * @returns A copy of the bucket state, or undefined.
   */
  getBucketState(key: string): { tokens: number; capacity: number; refillRate: number } | undefined {
    const bucket = this.buckets.get(key);
    if (!bucket) return undefined;
    this.refillBucket(bucket);
    return {
      tokens: bucket.tokens,
      capacity: bucket.capacity,
      refillRate: bucket.refillRate,
    };
  }

  /**
   * Get a summary of all active rate limit buckets.
   */
  getAllBucketStates(): Map<string, { tokens: number; capacity: number; refillRate: number }> {
    const result = new Map<string, { tokens: number; capacity: number; refillRate: number }>();
    for (const [key, bucket] of this.buckets) {
      this.refillBucket(bucket);
      result.set(key, {
        tokens: bucket.tokens,
        capacity: bucket.capacity,
        refillRate: bucket.refillRate,
      });
    }
    return result;
  }

  /**
   * Load rate limit state from PostgreSQL (if configured).
   *
   * Should be called at startup to restore buckets across restarts.
   */
  async loadFromDatabase(): Promise<void> {
    if (this.backend !== "postgres" || !isPostgresConfigured()) return;

    try {
      await this.ensurePgReady();
      const pool = getPool();
      const result = await pool.query<{ key: string; tokens: number; last_refill: string }>(
        "SELECT key, tokens, last_refill FROM model_proxy_rate_limits",
      );

      for (const row of result.rows) {
        // Parse the service account + model from the composite key
        // The key is in the format `serviceAccount:model`
        const lastRefill = new Date(row.last_refill).getTime();
        this.buckets.set(row.key, {
          tokens: row.tokens,
          capacity: row.tokens, // approximate — capacity stored separately
          refillRate: 0, // will be set when setLimit() is called from registry
          lastRefill,
        });
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          level: "warn",
          event: "rate_limiter_load_failed",
          message: "Failed to load rate limit state from PostgreSQL",
          error: (err as Error).message,
        }),
      );
    }
  }

  // ---------------------------------------------------------------------------
  // PostgreSQL helpers
  // ---------------------------------------------------------------------------

  /**
   * Ensure the PG schema is initialized.
   */
  private async ensurePgReady(): Promise<void> {
    if (!this.pgReady && isPostgresConfigured()) {
      await initializeSchema();
      this.pgReady = true;
    }
  }

  /**
   * Persist a single bucket's state to PostgreSQL.
   */
  private async persistBucketToDb(key: string, tokens: number, lastRefill: number): Promise<void> {
    try {
      await this.ensurePgReady();
      const pool = getPool();
      await pool.query(
        `INSERT INTO model_proxy_rate_limits (key, tokens, last_refill)
         VALUES ($1, $2, $3)
         ON CONFLICT (key)
         DO UPDATE SET tokens = EXCLUDED.tokens, last_refill = EXCLUDED.last_refill`,
        [key, Math.floor(tokens), new Date(lastRefill).toISOString()],
      );
    } catch {
      // Graceful degradation — in-memory state remains accurate
    }
  }

  /**
   * Delete a bucket from PostgreSQL.
   */
  private async deleteBucketFromDb(key: string): Promise<void> {
    try {
      await this.ensurePgReady();
      const pool = getPool();
      await pool.query("DELETE FROM model_proxy_rate_limits WHERE key = $1", [key]);
    } catch {
      // Graceful degradation
    }
  }

  /**
   * Refill a bucket's tokens based on elapsed time.
   *
   * @param bucket - The token bucket to refill.
   */
  private refillBucket(bucket: TokenBucket): void {
    const now = Date.now();
    const elapsedSeconds = (now - bucket.lastRefill) / 1000;
    if (elapsedSeconds > 0) {
      const tokensToAdd = elapsedSeconds * bucket.refillRate;
      bucket.tokens = Math.min(bucket.capacity, bucket.tokens + tokensToAdd);
      bucket.lastRefill = now;
    }
  }
}
