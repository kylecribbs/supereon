/**
 * Health check route handler.
 *
 * Returns the current health status of the model proxy service.
 * Used by Kubernetes liveness and readiness probes.
 *
 * @module routes/health
 */

import type { IncomingMessage, ServerResponse } from "node:http";

/**
 * Health status information returned by the health check endpoint.
 */
export interface HealthStatus {
  /** Service status. */
  status: "healthy" | "degraded" | "unhealthy";
  /** Service version. */
  version: string;
  /** ISO 8601 timestamp of the health check. */
  timestamp: string;
  /** Uptime in seconds. */
  uptime: number;
  /** Memory usage statistics. */
  memory?: {
    /** RSS memory in bytes. */
    rss: number;
    /** Heap used in bytes. */
    heapUsed: number;
    /** Heap total in bytes. */
    heapTotal: number;
  };
}

/**
 * Handle a GET /health request.
 *
 * Always returns a 200 OK with a JSON body containing the current
 * health status, version, uptime, and memory usage.
 *
 * @param _req - The incoming HTTP request.
 * @param res - The server response.
 */
export function handleHealth(_req: IncomingMessage, res: ServerResponse): void {
  const usage = process.memoryUsage();

  const status: HealthStatus = {
    status: "healthy",
    version: "0.1.0",
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
    memory: {
      rss: usage.rss,
      heapUsed: usage.heapUsed,
      heapTotal: usage.heapTotal,
    },
  };

  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify(status));
}
