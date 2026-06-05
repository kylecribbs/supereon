/**
 * Structured audit logger.
 *
 * Writes audit log entries as JSON lines to stdout (for log aggregation
 * via CloudWatch, ELK, Loki, etc.) and optionally to PostgreSQL for
 * long-term retention and querying.
 *
 * Audit logs capture every model access request for compliance purposes,
 * including who accessed what model, when, with what parameters, and
 * whether any guardrails were triggered.
 *
 * When PostgreSQL is configured (via AUDIT_DB_URL), entries are batched
 * and flushed periodically (every 5 seconds or when 100 entries accumulate)
 * for performance. If the database is unavailable, entries are still logged
 * to stdout and the batch is preserved for retry on the next flush.
 *
 * @module services/audit-log
 */

import type { ModelProvider, Environment } from "@forge/shared";
import { getPool, isPostgresConfigured, initializeSchema } from "./database.js";

/**
 * A single audit log entry for a model access event.
 */
export interface AuditEntry {
  /** Unique event identifier. */
  id: string;
  /** ISO 8601 timestamp. */
  timestamp: string;
  /** Event type. */
  event: "model_access" | "model_access_blocked" | "model_fallback" | "guardrail_triggered" | "error";
  /** K8s service account that initiated the request. */
  serviceAccount: string;
  /** The target model name. */
  model: string;
  /** The model provider. */
  provider: ModelProvider;
  /** HTTP method. */
  method: string;
  /** Request path. */
  path: string;
  /** HTTP status code. */
  statusCode: number;
  /** Request latency in milliseconds. */
  latencyMs: number;
  /** Number of prompt tokens. */
  promptTokens: number;
  /** Number of completion tokens. */
  completionTokens: number;
  /** Total tokens. */
  totalTokens: number;
  /** Whether guardrails passed. */
  isSafe: boolean;
  /** Whether output was flagged. */
  outputFlagged: boolean;
  /** Patterns flagged by guardrails. */
  flaggedPatterns: string[];
  /** Estimated cost in USD. */
  costUsd?: number;
  /** Deployment environment. */
  environment?: Environment;
  /** Error message (for error events). */
  error?: string;
  /** Request ID for traceability. */
  requestId?: string;
  /** Client IP address. */
  clientIp?: string;
}

/**
 * Configuration for the audit logger.
 */
export interface AuditLogConfig {
  /** Whether to write audit logs to stdout. */
  stdout: boolean;
  /** Whether to write audit logs to PostgreSQL. */
  postgres: boolean;
  /** Maximum batch size before forcing a flush. */
  batchSize: number;
  /** Maximum interval (ms) between automatic flushes. */
  flushIntervalMs: number;
}

/**
 * Service for writing structured audit log entries.
 *
 * Writes to stdout (always) and PostgreSQL (when AUDIT_DB_URL is set).
 * PostgreSQL writes are batched: entries accumulate in a buffer and are
 * flushed on every `log()` call if the batch size is reached, or
 * automatically every `flushIntervalMs`. This reduces write pressure on
 * the database.
 *
 * @example
 * ```typescript
 * const auditLog = new AuditLog({ stdout: true, postgres: false });
 * await auditLog.log({
 *   id: "req_123",
 *   event: "model_access",
 *   serviceAccount: "default:my-app",
 *   model: "gpt-4",
 *   provider: "openai",
 *   // ...
 * });
 * ```
 */
export class AuditLog {
  private readonly config: AuditLogConfig;
  private batch: AuditEntry[] = [];
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private schemaInitialized = false;

  /**
   * @param config - Audit log configuration.
   */
  constructor(config: Partial<AuditLogConfig> = {}) {
    const pgConfigured = config.postgres ?? isPostgresConfigured();
    this.config = {
      stdout: config.stdout ?? true,
      postgres: pgConfigured,
      batchSize: config.batchSize ?? 100,
      flushIntervalMs: config.flushIntervalMs ?? 5000,
    };

    // Start automatic flush timer if PG is configured
    if (this.config.postgres) {
      this.flushTimer = setInterval(() => {
        this.flush().catch((err) => {
          console.error(
            JSON.stringify({
              level: "error",
              event: "audit_log_auto_flush_failed",
              message: "Failed to flush audit log batch",
              error: (err as Error).message,
            }),
          );
        });
      }, this.config.flushIntervalMs);

      // Allow the timer to not block shutdown
      if (this.flushTimer && typeof this.flushTimer === "object" && "unref" in this.flushTimer) {
        this.flushTimer.unref();
      }
    }
  }

  /**
   * Initialize the PostgreSQL schema (idempotent).
   */
  async ensureSchema(): Promise<void> {
    if (this.config.postgres && !this.schemaInitialized) {
      await initializeSchema();
      this.schemaInitialized = true;
    }
  }

  /**
   * Write an audit log entry.
   *
   * Writes to stdout immediately. Batches entries for PostgreSQL and
   * flushes when batch size is reached.
   *
   * @param entry - The audit log entry to record.
   */
  async log(entry: Omit<AuditEntry, "timestamp"> & { timestamp?: string }): Promise<void> {
    const fullEntry: AuditEntry = {
      ...entry,
      timestamp: entry.timestamp ?? new Date().toISOString(),
    };

    // Always write to stdout for log aggregation
    if (this.config.stdout) {
      // eslint-disable-next-line no-console
      console.log(JSON.stringify(fullEntry));
    }

    // Batch for PostgreSQL
    if (this.config.postgres) {
      this.batch.push(fullEntry);

      if (this.batch.length >= this.config.batchSize) {
        await this.flush();
      }
    }
  }

  /**
   * Flush the current batch of audit entries to PostgreSQL.
   *
   * If the database is unavailable, the batch is preserved and will be
   * retried on the next flush cycle (no data loss).
   */
  async flush(): Promise<void> {
    if (this.batch.length === 0) return;
    if (!this.config.postgres) return;

    const entries = this.batch;
    this.batch = [];

    try {
      await this.ensureSchema();
      const pool = getPool();

      // Batch insert using a single multi-row INSERT statement
      const values: unknown[] = [];
      const placeholders: string[] = [];
      let idx = 1;

      for (const e of entries) {
        placeholders.push(
          `($${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++})`,
        );
        values.push(
          e.id,
          e.timestamp,
          e.event,
          e.serviceAccount,
          e.model,
          e.provider,
          e.statusCode,
          e.latencyMs,
          e.promptTokens,
          e.completionTokens,
          e.totalTokens,
          e.isSafe,
          JSON.stringify(e.flaggedPatterns),
          e.costUsd ?? null,
        );
      }

      await pool.query(
        `INSERT INTO model_proxy_requests
          (id, timestamp, event, service_account, model, provider,
           status_code, latency_ms, tokens_in, tokens_out, total_tokens,
           is_safe, flagged_patterns, estimated_cost)
         VALUES ${placeholders.join(", ")}`,
        values,
      );
    } catch (err) {
      // Restore entries to the front of the batch for retry
      this.batch = [...entries, ...this.batch];

      console.error(
        JSON.stringify({
          level: "error",
          event: "audit_log_postgres_flush_failed",
          message: "Failed to flush audit log batch to PostgreSQL",
          error: (err as Error).message,
          batchSize: entries.length,
        }),
      );
    }
  }

  /**
   * Cleanly shut down the audit log, flushing any pending entries.
   */
  async shutdown(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    await this.flush();
  }
}
