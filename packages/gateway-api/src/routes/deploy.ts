import type { ServerResponse } from "node:http";
import type { DeployRequest } from "@forge/shared";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import type { GatewayDependencies } from "../server.js";
import { handleError } from "../middleware/error-handler.js";

/**
 * POST /gateway/deploy
 *
 * Initiates a new application deployment.
 *
 * Request body:
 * ```json
 * { "app": "my-app", "image": "nginx:1.25", "environment": "staging", "clearance": "confidential", "mfaVerified": true }
 * ```
 *
 * Response `201`:
 * ```json
 * { "deploymentId": "uuid", "status": "pending", "url": "https://..." }
 * ```
 */
export function deployHandler(
  req: AuthenticatedRequest,
  res: ServerResponse,
  body: unknown,
  deps: GatewayDependencies,
  _params: Record<string, string>,
): void {
  (async () => {
    try {
      const payload = body as DeployRequest;
      const result = await deps.deploymentManager.deploy(payload, req.claims);

      res.writeHead(201, { "content-type": "application/json" });
      res.end(JSON.stringify(result));
    } catch (err) {
      handleError(res, err);
    }
  })();
}
