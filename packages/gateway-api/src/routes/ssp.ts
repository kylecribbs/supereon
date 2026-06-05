import type { ServerResponse } from "node:http";
import type { ImpactLevel } from "@forge/shared";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import type { GatewayDependencies } from "../server.js";
import { handleError } from "../middleware/error-handler.js";

/**
 * POST /gateway/ssp/generate
 *
 * Triggers generation of a System Security Plan (SSP) document for the
 * given application and impact level.
 *
 * Request body:
 * ```json
 * { "app": "my-app", "impact": "moderate" }
 * ```
 *
 * Response `200`:
 * ```json
 * { "path": "/tmp/forge/ssp/ssp-my-app-moderate-abc123.json" }
 * ```
 */
export function sspHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  body: unknown,
  deps: GatewayDependencies,
  _params: Record<string, string>,
): void {
  try {
    const payload = body as { app?: string; impact?: ImpactLevel };

    if (!payload.app || !payload.impact) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          error: { code: "VALIDATION_ERROR", message: "Fields 'app' and 'impact' are required" },
        }),
      );
      return;
    }

    const result = deps.sspService.generate(payload.app, payload.impact);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(result));
  } catch (err) {
    handleError(res, err);
  }
}
