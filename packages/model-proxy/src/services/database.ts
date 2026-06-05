/**
 * PostgreSQL connection pool and schema initialization.
 *
 * Provides a shared connection pool for audit logs, cost tracking, and
 * rate limiter persistence. All Postgres features are optional — if
 * AUDIT_DB_URL is not set, the pool remains null and operations degrade
 * gracefully to in-memory-only mode.
 *
 * @module services/database
 */

import pg from "pg";

let pool: pg.Pool | null = null;

/**
 * Get or create the shared PostgreSQL connection pool.
 *
 * The pool is lazily created on first access using the AUDIT_DB_URL
 * environment variable. If AUDIT_DB_URL is not set, an error is thrown
 * to signal that PG persistence was requested but not configured.
 *
 * @returns The shared pg.Pool instance.
 * @throws If AUDIT_DB_URL is not configured.
 */
export function getPool(): pg.Pool {
  if (!pool) {
    const url = process.env.AUDIT_DB_URL;
    if (!url) throw new Error("AUDIT_DB_URL not configured");
    pool = new pg.Pool({ connectionString: url, max: 10 });
  }
  return pool;
}

/**
 * Check whether the PostgreSQL database is reachable.
 *
 * @returns `true` if a connection could be established, `false` otherwise.
 */
export async function isDatabaseAvailable(): Promise<boolean> {
  try {
    const client = await getPool().connect();
    client.release();
    return true;
  } catch {
    return false;
  }
}

/**
 * Check whether PG persistence is configured (AUDIT_DB_URL is set).
 *
 * @returns `true` if AUDIT_DB_URL is set.
 */
export function isPostgresConfigured(): boolean {
  return !!process.env.AUDIT_DB_URL;
}

/**
 * Initialize the database schema.
 *
 * Creates the three tables used by the model proxy:
 * - `model_proxy_requests` — audit log entries
 * - `model_proxy_costs` — per-day, per-app, per-model cost aggregation
 * - `model_proxy_rate_limits` — rate limiter token bucket state
 *
 * All tables use IF NOT EXISTS so this is safe to call on every startup.
 */
export async function initializeSchema(): Promise<void> {
  const p = getPool();
  await p.query(`
    CREATE TABLE IF NOT EXISTS model_proxy_requests (
      id SERIAL PRIMARY KEY,
      timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      service_account TEXT,
      model TEXT NOT NULL,
      provider TEXT NOT NULL,
      tokens_in INTEGER DEFAULT 0,
      tokens_out INTEGER DEFAULT 0,
      latency_ms INTEGER,
      status_code INTEGER,
      guardrail_flags JSONB DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS model_proxy_costs (
      date DATE NOT NULL,
      service_account TEXT NOT NULL,
      model TEXT NOT NULL,
      provider TEXT NOT NULL,
      total_tokens BIGINT DEFAULT 0,
      request_count INTEGER DEFAULT 0,
      estimated_cost NUMERIC(12,6) DEFAULT 0,
      PRIMARY KEY (date, service_account, model)
    );
    CREATE TABLE IF NOT EXISTS model_proxy_rate_limits (
      key TEXT PRIMARY KEY,
      tokens INTEGER NOT NULL,
      last_refill TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS model_proxy_cache (
      hash VARCHAR(64) PRIMARY KEY,
      response TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

/**
 * Close the connection pool (for graceful shutdown).
 */
export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
