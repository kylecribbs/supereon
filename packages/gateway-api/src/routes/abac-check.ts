import type { ServerResponse } from "node:http";
import type { ABACCheckRequest, ABACCheckResponse, Environment } from "@forge/shared";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import type { GatewayDependencies } from "../server.js";
import { handleError } from "../middleware/error-handler.js";

/**
 * POST /gateway/abac-check
 *
 * Manually evaluates an ABAC policy against the provided user attributes.
 * Useful for debugging policy decisions and for the VS Code extension to
 * preview whether an action would be permitted.
 *
 * Request body:
 * ```json
 * { "action": "deploy", "resource": "production", "attributes": { "clearance": "confidential", "mfaVerified": true } }
 * ```
 *
 * Response `200`:
 * ```json
 * { "allowed": true }
 * ```
 */
export function abacCheckHandler(
  req: AuthenticatedRequest,
  res: ServerResponse,
  body: unknown,
  deps: GatewayDependencies,
  _params: Record<string, string>,
): void {
  try {
    const payload = body as ABACCheckRequest;

    if (!payload.action || !payload.resource) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          error: { code: "VALIDATION_ERROR", message: "Fields 'action' and 'resource' are required" },
        }),
      );
      return;
    }

    // Merge request attributes with the authenticated user's claims.
    const mergedClaims = {
      ...req.claims,
      ...(payload.attributes ?? {}),
    };

    const env = (payload.resource as Environment) in
      { dev: 1, staging: 1, production: 1 }
      ? (payload.resource as Environment)
      : "dev";

    const result: ABACCheckResponse = deps.abacEngine.evaluate(
      payload.action,
      payload.resource,
      mergedClaims,
      env,
    );

    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(result));
  } catch (err) {
    handleError(res, err);
  }
}
