import type { ServerResponse } from "node:http";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { auditLogger } from "../middleware/audit.js";
import { handleError } from "../middleware/error-handler.js";

// ── Helpers ───────────────────────────────────────────────────

/**
 * Parse optional query parameters for audit log filtering.
 * Extracts `from`, `to`, `userId`, `action`, `resource` from URL params.
 */
function parseAuditQuery(url: string): {
  from?: Date;
  to?: Date;
  userId?: string;
  action?: string;
  resource?: string;
} {
  const query: Record<string, string> = {};
  const qs = url.split("?").pop() ?? "";
  for (const part of qs.split("&")) {
    const [key, val] = part.split("=");
    if (key && val) {
      query[decodeURIComponent(key)] = decodeURIComponent(val);
    }
  }

  const filters: {
    from?: Date;
    to?: Date;
    userId?: string;
    action?: string;
    resource?: string;
  } = {};

  if (query["from"]) {
    const d = new Date(query["from"]);
    if (!isNaN(d.getTime())) filters.from = d;
  }
  if (query["to"]) {
    const d = new Date(query["to"]);
    if (!isNaN(d.getTime())) filters.to = d;
  }
  if (query["userId"]) filters.userId = query["userId"];
  if (query["action"]) filters.action = query["action"];
  if (query["resource"]) filters.resource = query["resource"];

  return filters;
}

/**
 * Parse `format` from URL query string, defaulting to "json".
 */
function parseExportFormat(url: string): "json" | "csv" {
  const qs = url.split("?").pop() ?? "";
  for (const part of qs.split("&")) {
    const [key, val] = part.split("=");
    if (key && val && decodeURIComponent(key) === "format") {
      const f = decodeURIComponent(val).toLowerCase();
      if (f === "csv") return "csv";
    }
  }
  return "json";
}

// ── Route Handlers ────────────────────────────────────────────

/**
 * GET /gateway/audit/logs
 *
 * Query audit logs with optional filters.
 *
 * Query params:
 *   - from    ISO date string (filter entries after this timestamp)
 *   - to      ISO date string (filter entries before this timestamp)
 *   - userId  Filter by user ID (exact match)
 *   - action  Filter by action (exact match)
 *   - resource Filter by resource (exact match)
 */
export function auditLogsHandler(
  req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  _deps: unknown,
  _params: Record<string, string>,
): void {
  (async () => {
    try {
      const filters = parseAuditQuery(req.url ?? "");
      const entries = await auditLogger.query(filters);

      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ entries, count: entries.length }));
    } catch (err) {
      handleError(res, err);
    }
  })();
}

/**
 * GET /gateway/audit/export
 *
 * Export audit logs. Supports JSON and CSV formats.
 *
 * Query params:
 *   - from   ISO date string (required — start of export window)
 *   - to     ISO date string (required — end of export window)
 *   - format "json" (default) or "csv"
 */
export function auditExportHandler(
  req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  _deps: unknown,
  _params: Record<string, string>,
): void {
  (async () => {
    try {
      const filters = parseAuditQuery(req.url ?? "");
      const format = parseExportFormat(req.url ?? "");

      if (!filters.from || !filters.to) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: {
              code: "VALIDATION_ERROR",
              message: "Both 'from' and 'to' query parameters are required for export",
            },
          }),
        );
        return;
      }

      const data = await auditLogger.export(format, {
        from: filters.from,
        to: filters.to,
      });

      const contentType = format === "csv" ? "text/csv" : "application/json";
      res.writeHead(200, { "content-type": contentType });
      res.end(data);
    } catch (err) {
      handleError(res, err);
    }
  })();
}
