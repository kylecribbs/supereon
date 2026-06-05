import type { ServerResponse } from "node:http";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import type { GatewayDependencies } from "../server.js";

/**
 * GET /gateway/models
 *
 * Returns all models from the model registry, grouped by environment.
 *
 * Response `200`:
 * ```json
 * {
 *   "dev": [{ "name": "gpt-4o", "provider": "openai", ... }],
 *   "staging": [...],
 *   "production": [...]
 * }
 * ```
 */
export function modelsHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  deps: GatewayDependencies,
  _params: Record<string, string>,
): void {
  try {
    const models = deps.modelService.getAllModels();
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(models));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { code: "MODEL_REGISTRY_ERROR", message } }));
  }
}
