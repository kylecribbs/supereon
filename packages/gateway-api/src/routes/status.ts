import type { ServerResponse } from "node:http";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import type { DeploymentManager } from "../services/deployment-manager.js";
import { handleError } from "../middleware/error-handler.js";

/**
 * GET /gateway/status/:id
 *
 * Returns the current status, health, latency, and replica count for a
 * deployment.
 *
 * Response `200`:
 * ```json
 * { "status": "running", "healthy": true, "latencyP99": "42ms", "replicas": 3, "updatedAt": "..." }
 * ```
 *
 * Response `404`: deployment not found.
 */
export function statusHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  deps: { deploymentManager: DeploymentManager },
  params: Record<string, string>,
): void {
  (async () => {
    try {
      const id = params["id"];
      if (!id) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { code: "VALIDATION_ERROR", message: "Missing deployment ID in path" } }));
        return;
      }

      const status = await deps.deploymentManager.getStatus(id);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(status));
    } catch (err) {
      handleError(res, err);
    }
  })();
}
