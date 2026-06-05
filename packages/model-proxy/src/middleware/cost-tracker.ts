/**
 * Token cost tracking middleware.
 *
 * Tracks token usage and estimated costs per app (service account) per model.
 * Uses in-memory storage as primary, with optional PostgreSQL persistence
 * for durability across restarts and multi-replica deployments.
 *
 * When AUDIT_DB_URL is configured, accumulated costs are periodically
 * flushed to the `model_proxy_costs` table (every 5 minutes) and also
 * flushed on graceful shutdown.
 *
 * @module middleware/cost-tracker
 */

import { getPool, isPostgresConfigured, initializeSchema } from "../services/database.js";

/**
 * Accumulated cost and usage for a single app+model combination.
 */
export interface CostEntry {
  /** K8s service account identifier. */
  serviceAccount: string;
  /** Model name. */
  model: string;
  /** Total prompt tokens consumed. */
  promptTokens: number;
  /** Total completion tokens generated. */
  completionTokens: number;
  /** Total tokens consumed. */
  totalTokens: number;
  /** Total estimated cost in USD. */
  costUsd: number;
  /** Number of requests made. */
  requestCount: number;
  /** Timestamp (epoch ms) of the first recorded request. */
  firstRequest: number;
  /** Timestamp (epoch ms) of the most recent request. */
  lastRequest: number;
}

/**
 * Cost report covering all apps and models.
 */
export interface CostReport {
  /** Per-app, per-model cost entries. */
  entries: CostEntry[];
  /** Total estimated cost across all entries. */
  totalCostUsd: number;
  /** Total tokens consumed across all entries. */
  totalTokens: number;
  /** Timestamp of the report generation. */
  generatedAt: string;
}

/**
 * Cost tracker with optional PostgreSQL persistence.
 *
 * In-memory map is the primary store for low-latency reads. When PG is
 * configured, a periodic flush writes aggregated daily costs to the
 * `model_proxy_costs` table. On startup, previously persisted costs
 * are loaded to restore accumulated state.
 *
 * @example
 * ```typescript
 * const tracker = new CostTracker();
 * tracker.track("my-app", "gpt-4", 100, 50, 0.00001, 0.00003);
 * const report = tracker.getReport();
 * ```
 */
export class CostTracker {
  /** Map of composite key (`serviceAccount:model`) → cost entry. */
  private entries: Map<string, CostEntry> = new Map();
  /** Flush interval handle (for cleanup on shutdown). */
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  /** Whether PG persistence has been initialized. */
  private pgReady = false;

  constructor() {
    this.startFlushTimer();
  }

  /**
   * Record token usage and cost for a request.
   *
   * Updates the in-memory entry immediately. The change will be persisted
   * to PostgreSQL on the next periodic flush.
   *
   * @param serviceAccount - The K8s service account.
   * @param model - The model name.
   * @param promptTokens - Number of prompt tokens used.
   * @param completionTokens - Number of completion tokens generated.
   * @param costPerInputToken - Cost per input token in USD (from model registry).
   * @param costPerOutputToken - Cost per output token in USD (from model registry).
   */
  track(
    serviceAccount: string,
    model: string,
    promptTokens: number,
    completionTokens: number,
    costPerInputToken?: number,
    costPerOutputToken?: number,
  ): void {
    const key = `${serviceAccount}:${model}`;
    const now = Date.now();
    const inputCost = (costPerInputToken ?? 0) * promptTokens;
    const outputCost = (costPerOutputToken ?? 0) * completionTokens;
    const requestCost = inputCost + outputCost;

    const existing = this.entries.get(key);

    if (existing) {
      existing.promptTokens += promptTokens;
      existing.completionTokens += completionTokens;
      existing.totalTokens += promptTokens + completionTokens;
      existing.costUsd += requestCost;
      existing.requestCount += 1;
      existing.lastRequest = now;
    } else {
      this.entries.set(key, {
        serviceAccount,
        model,
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
        costUsd: requestCost,
        requestCount: 1,
        firstRequest: now,
        lastRequest: now,
      });
    }
  }

  /**
   * Get the accumulated cost entry for a specific app+model combination.
   *
   * @param serviceAccount - The K8s service account.
   * @param model - The model name.
   * @returns The cost entry, or undefined if no usage recorded.
   */
  getEntry(serviceAccount: string, model: string): CostEntry | undefined {
    return this.entries.get(`${serviceAccount}:${model}`);
  }

  /**
   * Get a full cost report across all apps and models.
   *
   * @returns A cost report snapshot.
   */
  getReport(): CostReport {
    const entries = Array.from(this.entries.values());
    const totalCostUsd = entries.reduce((sum, e) => sum + e.costUsd, 0);
    const totalTokens = entries.reduce((sum, e) => sum + e.totalTokens, 0);

    return {
      entries,
      totalCostUsd,
      totalTokens,
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Reset all accumulated cost data (both in-memory and PG).
   */
  async reset(): Promise<void> {
    this.entries.clear();
    if (isPostgresConfigured()) {
      try {
        const pool = getPool();
        await pool.query("DELETE FROM model_proxy_costs");
      } catch {
        // Graceful degradation
      }
    }
  }

  // ---------------------------------------------------------------------------
  // PostgreSQL persistence
  // ---------------------------------------------------------------------------

  /**
   * Flush all in-memory cost entries to the `model_proxy_costs` table.
   *
   * Merges the in-memory totals into the daily aggregation table using
   * UPSERT (INSERT ... ON CONFLICT DO UPDATE).
   */
  async flushToDatabase(): Promise<void> {
    if (!isPostgresConfigured()) return;
    if (this.entries.size === 0) return;

    try {
      if (!this.pgReady) {
        await initializeSchema();
        this.pgReady = true;
      }

      const pool = getPool();
      const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

      for (const entry of this.entries.values()) {
        await pool.query(
          `INSERT INTO model_proxy_costs (date, service_account, model, provider, total_tokens, request_count, estimated_cost)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (date, service_account, model)
           DO UPDATE SET
             total_tokens = model_proxy_costs.total_tokens + EXCLUDED.total_tokens,
             request_count = model_proxy_costs.request_count + EXCLUDED.request_count,
             estimated_cost = model_proxy_costs.estimated_cost + EXCLUDED.estimated_cost`,
          [
            today,
            entry.serviceAccount,
            entry.model,
            entry.model.split("-")[0] ?? "unknown", // derive provider from model name prefix
            entry.totalTokens,
            entry.requestCount,
            entry.costUsd.toFixed(6),
          ],
        );
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          level: "error",
          event: "cost_tracker_flush_failed",
          message: "Failed to flush cost data to PostgreSQL",
          error: (err as Error).message,
        }),
      );
    }
  }

  /**
   * Load accumulated cost data from PostgreSQL into memory.
   *
   * Called at startup to restore state across restarts.
   */
  async loadFromDatabase(): Promise<void> {
    if (!isPostgresConfigured()) return;

    try {
      if (!this.pgReady) {
        await initializeSchema();
        this.pgReady = true;
      }

      const pool = getPool();
      const result = await pool.query<{
        service_account: string;
        model: string;
        total_tokens: bigint;
        request_count: number;
        estimated_cost: string;
      }>("SELECT service_account, model, total_tokens, request_count, estimated_cost FROM model_proxy_costs");

      for (const row of result.rows) {
        const key = `${row.service_account}:${row.model}`;
        this.entries.set(key, {
          serviceAccount: row.service_account,
          model: row.model,
          promptTokens: 0, // PG only stores aggregates, not per-type breakdown
          completionTokens: 0,
          totalTokens: Number(row.total_tokens),
          costUsd: parseFloat(row.estimated_cost),
          requestCount: row.request_count,
          firstRequest: Date.now(), // approximate — PG stores daily aggregates
          lastRequest: Date.now(),
        });
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          level: "warn",
          event: "cost_tracker_load_failed",
          message: "Failed to load cost data from PostgreSQL, starting fresh",
          error: (err as Error).message,
        }),
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  /**
   * Start the periodic flush timer (every 5 minutes).
   */
  private startFlushTimer(): void {
    if (!isPostgresConfigured()) return;

    this.flushTimer = setInterval(() => {
      this.flushToDatabase().catch(() => {
        // Error already logged in flushToDatabase
      });
    }, 5 * 60 * 1000); // 5 minutes

    // Don't keep the process alive just for flushing
    if (this.flushTimer && typeof this.flushTimer === "object" && "unref" in this.flushTimer) {
      this.flushTimer.unref();
    }
  }

  /**
   * Shut down the cost tracker, flushing pending data to PG.
   *
   * Call this on SIGTERM/SIGINT for graceful shutdown.
   */
  async shutdown(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    await this.flushToDatabase();
  }
}
