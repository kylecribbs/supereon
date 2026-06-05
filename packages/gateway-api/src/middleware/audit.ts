import pg from "pg";
import type { AuthenticatedRequest } from "./auth.js";
import type { ServerResponse } from "node:http";

// ── Types ─────────────────────────────────────────────────────

export interface AuditEntry {
  timestamp: Date;
  userId: string;
  action: string;
  resource: string;
  result: "success" | "failure";
  details: Record<string, unknown>;
  sourceIp: string;
}

export interface AuditQuery {
  from?: Date;
  to?: Date;
  userId?: string;
  action?: string;
  resource?: string;
}

// ── Logger ────────────────────────────────────────────────────

let poolInstance: pg.Pool | null = null;

/**
 * Set the PG pool used by the audit logger.
 * Called automatically from server.ts. Tests can inject a mock pool.
 */
export function setAuditPool(pool: pg.Pool | null): void {
  poolInstance = pool;
}

/**
 * AuditLogger — records API request telemetry to PostgreSQL,
 * falling back to console logging when PG is unavailable.
 */
export const auditLogger = {
  /**
   * Log an audit entry.  Writes to the `audit_gateway_requests` table
   * when PG is available, otherwise writes to stderr.
   */
  async log(entry: Omit<AuditEntry, "timestamp">): Promise<void> {
    try {
      if (poolInstance) {
        await poolInstance.query(
          `INSERT INTO audit_gateway_requests (user_id, action, resource, result, details, source_ip)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            entry.userId,
            entry.action,
            entry.resource,
            entry.result,
            JSON.stringify(entry.details),
            entry.sourceIp,
          ],
        );
      } else {
        fallbackLog(entry);
      }
    } catch {
      fallbackLog(entry);
    }
  },

  /**
   * Query audit logs with optional filters.
   * Returns entries ordered by timestamp descending (newest first).
   */
  async query(filters: AuditQuery = {}): Promise<AuditEntry[]> {
    if (!poolInstance) return [];

    const conditions: string[] = [];
    const params: unknown[] = [];
    let paramIndex = 1;

    if (filters.from) {
      conditions.push(`timestamp >= $${paramIndex++}`);
      params.push(filters.from.toISOString());
    }
    if (filters.to) {
      conditions.push(`timestamp <= $${paramIndex++}`);
      params.push(filters.to.toISOString());
    }
    if (filters.userId) {
      conditions.push(`user_id = $${paramIndex++}`);
      params.push(filters.userId);
    }
    if (filters.action) {
      conditions.push(`action = $${paramIndex++}`);
      params.push(filters.action);
    }
    if (filters.resource) {
      conditions.push(`resource = $${paramIndex++}`);
      params.push(filters.resource);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const query = `SELECT * FROM audit_gateway_requests ${where} ORDER BY timestamp DESC LIMIT 1000`;

    try {
      const { rows } = await poolInstance.query(query, params);
      return rows.map(rowToAuditEntry);
    } catch {
      return [];
    }
  },

  /**
   * Export audit logs as JSON or CSV string.
   */
  async export(
    format: "json" | "csv",
    filters: { from: Date; to: Date },
  ): Promise<string> {
    const entries = await this.query({
      from: filters.from,
      to: filters.to,
    });

    if (format === "csv") {
      return entriesToCsv(entries);
    }
    return JSON.stringify(entries, null, 2);
  },
};

// ── Helpers ───────────────────────────────────────────────────

function rowToAuditEntry(row: Record<string, unknown>): AuditEntry {
  return {
    timestamp: new Date(row.timestamp as string),
    userId: row.user_id as string,
    action: row.action as string,
    resource: row.resource as string,
    result: (row.result as "success" | "failure"),
    details: (row.details as Record<string, unknown>) ?? {},
    sourceIp: (row.source_ip as string) ?? "",
  };
}

function entriesToCsv(entries: AuditEntry[]): string {
  const header = "timestamp,userId,action,resource,result,sourceIp";
  const rows = entries.map((e) => {
    const ts = e.timestamp.toISOString();
    const details = JSON.stringify(e.details).replace(/"/g, '""');
    return `${ts},"${e.userId}","${e.action}","${e.resource}",${e.result},"${e.sourceIp}","${details}"`;
  });
  return [header, ...rows].join("\n");
}

function fallbackLog(entry: Omit<AuditEntry, "timestamp">): void {
  process.stderr.write(
    JSON.stringify({
      level: "audit",
      timestamp: new Date().toISOString(),
      ...entry,
    }) + "\n",
  );
}

// ── Express-style middleware wrapper ──────────────────────────

/**
 * Lightweight audit middleware that logs every API request.
 * Extracts user info from the JWT claims and records the outcome.
 */
export function auditMiddleware(
  req: AuthenticatedRequest,
  res: ServerResponse,
  action: string,
  resource: string,
  startTime: bigint,
): void {
  const userId = req.claims?.sub ?? "anonymous";
  const sourceIp = req.socket?.remoteAddress ?? "";
  const result: "success" | "failure" =
    res.statusCode >= 200 && res.statusCode < 400 ? "success" : "failure";

  auditLogger.log({
    userId,
    action,
    resource,
    result,
    details: {
      method: req.method,
      path: req.url,
      statusCode: res.statusCode,
      requestId: req.requestId,
      latencyMs: Number(Number(process.hrtime.bigint() - startTime) / 1_000_000).toFixed(2),
    },
    sourceIp,
  });
}
