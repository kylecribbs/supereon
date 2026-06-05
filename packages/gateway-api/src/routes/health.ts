import type { ServerResponse } from "node:http";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import type { GatewayDependencies } from "../server.js";

/**
 * GET /health
 *
 * Simple liveness probe.  Returns `200 OK` with a JSON body confirming
 * the service is running.
 *
 * Response `200`:
 * ```json
 * { "status": "ok", "service": "forge-gateway-api", "uptime": 123.45 }
 * ```
 */
export function healthHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  _deps: GatewayDependencies,
  _params: Record<string, string>,
): void {
  res.writeHead(200, {
    "content-type": "application/json",
  });
  res.end(
    JSON.stringify({
      status: "ok",
      service: "forge-gateway-api",
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    }),
  );
}
