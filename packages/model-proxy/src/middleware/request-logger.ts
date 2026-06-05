/**
 * Structured request/response logging middleware.
 *
 * Logs every proxy request as a structured JSON line to stdout.
 * Captures timestamps, latency, service account, model, provider,
 * token counts, and guardrail flags for audit and observability.
 *
 * Output format is compatible with log aggregators (CloudWatch, ELK, Loki).
 *
 * @module middleware/request-logger
 */

/**
 * Structured log entry for a proxied request.
 */
export interface RequestLogEntry {
  /** Log level. */
  level: "info" | "warn" | "error";
  /** Event type identifier. */
  event: string;
  /** ISO 8601 timestamp of the request. */
  timestamp: string;
  /** HTTP method. */
  method: string;
  /** Request path. */
  path: string;
  /** HTTP status code returned to the client. */
  statusCode: number;
  /** Request latency in milliseconds. */
  latencyMs: number;
  /** K8s service account that made the request. */
  serviceAccount: string;
  /** The target model name (if applicable). */
  model?: string;
  /** The model provider (if applicable). */
  provider?: string;
  /** Number of prompt tokens consumed. */
  promptTokens?: number;
  /** Number of completion tokens generated. */
  completionTokens?: number;
  /** Total tokens consumed. */
  totalTokens?: number;
  /** Whether the request passed guardrail checks. */
  isSafe?: boolean;
  /** Whether the output was flagged by guardrails. */
  outputFlagged?: boolean;
  /** Patterns flagged by guardrails. */
  flaggedPatterns?: string[];
  /** Cost of the request in USD (if calculable). */
  costUsd?: number;
  /** Error message if the request failed. */
  error?: string;
  /** Request ID for traceability. */
  requestId?: string;
}

/**
 * Log a structured request entry to stdout.
 *
 * @param entry - The structured log entry.
 */
export function logRequest(entry: RequestLogEntry): void {
  // eslint-disable-next-line no-console
  console.log(JSON.stringify(entry));
}
