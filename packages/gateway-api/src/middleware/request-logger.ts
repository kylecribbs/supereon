import type { AuthenticatedRequest } from "./auth.js";
import type { ServerResponse } from "node:http";

/**
 * Structured JSON logger for HTTP request telemetry.
 *
 * Each log line is a single JSON object for easy ingestion by log
 * aggregators (e.g. ELK, Splunk, CloudWatch).
 */
export const requestLogger = {
  /**
   * Log an HTTP request after it has been handled.
   *
   * @param req       - The incoming request (with `requestId` and optional `claims`).
   * @param res       - The server response.
   * @param startTime - High-resolution start time (from `process.hrtime.bigint()`).
   */
  log(
    req: AuthenticatedRequest,
    res: ServerResponse,
    startTime: bigint,
  ): void {
    const endTime = process.hrtime.bigint();
    const latencyUs = Number(endTime - startTime) / 1000;
    const latencyMs = (latencyUs / 1000).toFixed(2);

    const entry: Record<string, unknown> = {
      timestamp: new Date().toISOString(),
      requestId: req.requestId,
      method: req.method,
      path: req.url,
      statusCode: res.statusCode,
      latencyMs: Number(latencyMs),
      userId: (req as AuthenticatedRequest).claims?.sub ?? "anonymous",
      userAgent: req.headers["user-agent"],
      sourceIp: req.socket?.remoteAddress,
    };

    // Use stderr so stdout can be reserved for application output if needed.
    process.stderr.write(JSON.stringify(entry) + "\n");
  },
};
