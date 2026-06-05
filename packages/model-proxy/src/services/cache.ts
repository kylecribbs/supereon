/**
 * Response cache service.
 *
 * Provides caching for model responses keyed by a hash of
 * (model + serialized messages + temperature). Supports both in-memory
 * and PostgreSQL backends.
 *
 * Each cache entry has a configurable TTL (time-to-live). Expired entries
 * are lazily evicted on read.
 *
 * @module services/cache
 */

import { createHash } from "node:crypto";
import { getPool, isPostgresConfigured, initializeSchema } from "./database.js";

// ---------------------------------------------------------------------------
// Cache Backend Interface
// ---------------------------------------------------------------------------

/**
 * Generic cache backend contract.
 *
 * Implementations can be in-memory, PostgreSQL, Redis, etc.
 */
export interface CacheBackend {
  /** Retrieve a value by key. Returns `undefined` if not found or expired. */
  get(key: string): Promise<unknown> | unknown;
  /** Store a value with an optional TTL (in ms). */
  set(key: string, value: unknown, ttl?: number): void | Promise<void>;
  /** Delete a specific key. */
  delete(key: string): void | Promise<void>;
  /** Clear all entries (or expired entries only for persistent backends). */
  clear(): void | Promise<void>;
  /** Build a deterministic cache key from model, messages, and temperature. */
  buildKey(model: string, messages: unknown[], temperature?: number): string;
}

// ---------------------------------------------------------------------------
// Cache Entry
// ---------------------------------------------------------------------------

/**
 * A cached response entry with metadata.
 */
interface CacheEntry {
  /** The cached response body (JSON-serializable). */
  response: unknown;
  /** Timestamp (epoch ms) when this entry was created. */
  createdAt: number;
  /** Timestamp (epoch ms) when this entry expires. */
  expiresAt: number;
  /** Number of times this cache entry has been accessed. */
  hitCount: number;
}

/**
 * Options for configuring the response cache.
 */
export interface CacheOptions {
  /** Default TTL in milliseconds (defaults to 60000 — 1 minute). */
  ttlMs: number;
  /** Maximum number of entries in the cache (defaults to 1000). */
  maxEntries: number;
}

/**
 * Default cache options.
 */
const DEFAULT_OPTIONS: CacheOptions = {
  ttlMs: 60_000,
  maxEntries: 1_000,
};

// ---------------------------------------------------------------------------
// In-Memory Backend (was ResponseCache)
// ---------------------------------------------------------------------------

/**
 * In-memory LRU response cache backend.
 *
 * Thread-safe within a single Node.js process. For multi-replica deployments,
 * use {@link PostgresCacheBackend} instead.
 *
 * @example
 * ```typescript
 * const cache = new MemoryCacheBackend({ ttlMs: 120000, maxEntries: 500 });
 * const key = cache.buildKey("gpt-4", messages, 0.7);
 * const cached = cache.get(key);
 * ```
 */
export class MemoryCacheBackend implements CacheBackend {
  private readonly cache: Map<string, CacheEntry> = new Map();
  private readonly options: CacheOptions;

  /**
   * @param options - Optional cache configuration overrides.
   */
  constructor(options: Partial<CacheOptions> = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  /**
   * Build a cache key from the request parameters.
   *
   * Uses SHA-256 hash of (model + JSON messages + temperature) to create
   * a deterministic key for cache lookup.
   *
   * @param model - The model name.
   * @param messages - The chat messages array.
   * @param temperature - The temperature setting.
   * @returns A hex-encoded SHA-256 hash string.
   */
  buildKey(model: string, messages: unknown[], temperature?: number): string {
    const hash = createHash("sha256");
    hash.update(model);
    hash.update(JSON.stringify(messages));
    hash.update(String(temperature ?? 0.7));
    return hash.digest("hex");
  }

  /**
   * Retrieve a cached response.
   *
   * Returns `undefined` if the key is not found or the entry has expired.
   * Expired entries are deleted lazily.
   *
   * @param key - The cache key (from `buildKey`).
   * @returns The cached response, or `undefined`.
   */
  get(key: string): unknown | undefined {
    const entry = this.cache.get(key);

    if (!entry) return undefined;

    // Check expiration
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return undefined;
    }

    entry.hitCount += 1;
    return entry.response;
  }

  /**
   * Store a response in the cache.
   *
   * If the cache is at capacity, the oldest entry (by creation time) is
   * evicted to make room.
   *
   * @param key - The cache key.
   * @param response - The response data to cache.
   * @param _ttl - Optional TTL override (not used for memory backend).
   */
  set(key: string, response: unknown, _ttl?: number): void {
    // Evict oldest entry if at capacity
    if (this.cache.size >= this.options.maxEntries) {
      this.evictOldest();
    }

    const now = Date.now();
    this.cache.set(key, {
      response,
      createdAt: now,
      expiresAt: now + (_ttl ?? this.options.ttlMs),
      hitCount: 0,
    });
  }

  /**
   * Delete a specific cache entry.
   *
   * @param key - The cache key to delete.
   */
  delete(key: string): void {
    this.cache.delete(key);
  }

  /**
   * Invalidate a specific cache entry.
   *
   * @deprecated Use `delete` instead.
   * @param key - The cache key to invalidate.
   */
  invalidate(key: string): void {
    this.delete(key);
  }

  /**
   * Clear all cached entries.
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Get the number of entries currently in the cache.
   */
  get size(): number {
    return this.cache.size;
  }

  /**
   * Get cache statistics for monitoring.
   */
  getStats(): {
    size: number;
    maxEntries: number;
    ttlMs: number;
    hitRate: number;
  } {
    let totalHits = 0;
    let totalEntries = 0;

    for (const entry of this.cache.values()) {
      totalHits += entry.hitCount;
      totalEntries += 1;
    }

    return {
      size: this.cache.size,
      maxEntries: this.options.maxEntries,
      ttlMs: this.options.ttlMs,
      hitRate: totalEntries > 0 ? totalHits / totalEntries : 0,
    };
  }

  /**
   * Evict the oldest cache entry based on creation time.
   */
  private evictOldest(): void {
    let oldestKey: string | undefined;
    let oldestTime = Infinity;

    for (const [key, entry] of this.cache.entries()) {
      if (entry.createdAt < oldestTime) {
        oldestTime = entry.createdAt;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      this.cache.delete(oldestKey);
    }
  }
}

// ---------------------------------------------------------------------------
// Backward-compatible alias
// ---------------------------------------------------------------------------

/**
 * @deprecated Use `MemoryCacheBackend` instead. This alias is kept for
 *             backward compatibility.
 */
export const ResponseCache = MemoryCacheBackend;

// ---------------------------------------------------------------------------
// PostgreSQL Backend
// ---------------------------------------------------------------------------

/**
 * PostgreSQL-backed cache backend.
 *
 * Persists cache entries to the `model_proxy_cache` table. Requires
 * `AUDIT_DB_URL` to be configured. If the database is unavailable, all
 * operations degrade gracefully (returns `undefined` for reads, logs
 * errors for writes).
 *
 * @example
 * ```typescript
 * const backend = new PostgresCacheBackend();
 * await backend.set("key", { data: "value" });
 * const val = await backend.get("key");
 * ```
 */
export class PostgresCacheBackend implements CacheBackend {
  private schemaReady = false;

  /**
   * Build a cache key from the request parameters.
   *
   * Uses SHA-256 hash of (model + JSON messages + temperature) to create
   * a deterministic key for cache lookup.
   */
  buildKey(model: string, messages: unknown[], temperature?: number): string {
    const hash = createHash("sha256");
    hash.update(model);
    hash.update(JSON.stringify(messages));
    hash.update(String(temperature ?? 0.7));
    return hash.digest("hex");
  }

  /**
   * Retrieve a cached value from PostgreSQL.
   *
   * @param key - The cache key.
   * @returns The cached value, or `undefined` if not found / expired / DB error.
   */
  async get(key: string): Promise<unknown | undefined> {
    try {
      await this.ensureSchema();
      const pool = getPool();
      const result = await pool.query<{ response: string }>(
        "SELECT response FROM model_proxy_cache WHERE hash = $1 AND expires_at > NOW()",
        [key],
      );
      if (result.rows.length === 0) return undefined;
      return JSON.parse(result.rows[0]!.response);
    } catch {
      return undefined;
    }
  }

  /**
   * Store a value in PostgreSQL.
   *
   * @param key - The cache key.
   * @param value - The value to cache (must be JSON-serializable).
   * @param ttl - TTL in milliseconds (defaults to 60000).
   */
  async set(key: string, value: unknown, ttl?: number): Promise<void> {
    try {
      await this.ensureSchema();
      const pool = getPool();
      const ttlValue = ttl ?? 60_000;
      await pool.query(
        `INSERT INTO model_proxy_cache (hash, response, expires_at, created_at)
         VALUES ($1, $2, NOW() + ($3 || ' milliseconds')::INTERVAL, NOW())
         ON CONFLICT (hash)
         DO UPDATE SET response = EXCLUDED.response, expires_at = EXCLUDED.expires_at`,
        [key, JSON.stringify(value), String(ttlValue)],
      );
    } catch (err) {
      console.error(
        JSON.stringify({
          level: "error",
          event: "cache_postgres_set_failed",
          message: "Failed to write cache entry to PostgreSQL",
          error: (err as Error).message,
        }),
      );
    }
  }

  /**
   * Delete a specific cache entry.
   *
   * @param key - The cache key to delete.
   */
  async delete(key: string): Promise<void> {
    try {
      await this.ensureSchema();
      const pool = getPool();
      await pool.query("DELETE FROM model_proxy_cache WHERE hash = $1", [key]);
    } catch {
      // Graceful degradation
    }
  }

  /**
   * Clear expired cache entries from PostgreSQL.
   *
   * This removes all entries whose `expires_at` is in the past.
   */
  async clear(): Promise<void> {
    try {
      await this.ensureSchema();
      const pool = getPool();
      await pool.query("DELETE FROM model_proxy_cache WHERE expires_at < NOW()");
    } catch {
      // Graceful degradation
    }
  }

  /**
   * Ensure the PostgreSQL schema has been initialized.
   */
  private async ensureSchema(): Promise<void> {
    if (!this.schemaReady && isPostgresConfigured()) {
      await initializeSchema();
      this.schemaReady = true;
    }
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/**
 * Get the configured cache backend type from the environment.
 */
function getBackendType(): "memory" | "postgres" {
  const backend = (process.env.CACHE_BACKEND ?? "memory").toLowerCase();
  if (backend === "postgres") return "postgres";
  return "memory";
}

/**
 * Create a cache backend based on the `CACHE_BACKEND` environment variable.
 *
 * - `memory` (default): In-memory LRU cache via {@link MemoryCacheBackend}.
 * - `postgres`: PostgreSQL-backed cache via {@link PostgresCacheBackend}.
 *
 * @param backend - Optional override for the backend type. If not provided,
 *                  the value of `CACHE_BACKEND` env var is used.
 * @param options - Options passed to the memory backend (ignored for postgres).
 * @returns A {@link CacheBackend} instance.
 *
 * @example
 * ```typescript
 * const cache = createCache();
 * await cache.set("key", value);
 * const val = await cache.get("key");
 * ```
 */
export function createCache(
  backend?: "memory" | "postgres",
  options?: Partial<CacheOptions>,
): CacheBackend {
  const type = backend ?? getBackendType();
  if (type === "postgres") {
    return new PostgresCacheBackend();
  }
  return new MemoryCacheBackend(options);
}
