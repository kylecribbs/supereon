import type { ServerResponse } from "node:http";
import type { Environment } from "@forge/shared";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import type { GatewayDependencies } from "../server.js";
import { handleError } from "../middleware/error-handler.js";

/**
 * POST /gateway/promote
 *
 * Promotes an application from one environment to another (e.g. staging → production).
 * Requires appropriate clearance and MFA for production promotions.
 *
 * Request body:
 * ```json
 * { "app": "my-app", "from": "staging", "to": "production", "commit": "abc123", "mfaVerified": true }
 * ```
 *
 * Response `200`:
 * ```json
 * { "deploymentId": "uuid", "status": "pending" }
 * ```
 */
export function promotionHandler(
  req: AuthenticatedRequest,
  res: ServerResponse,
  body: unknown,
  deps: GatewayDependencies,
  _params: Record<string, string>,
): void {
  (async () => {
    try {
      const payload = body as {
        app?: string;
        from?: string;
        to?: string;
        commit?: string;
        mfaVerified?: boolean;
      };

      if (!payload.app || !payload.from || !payload.to || !payload.commit) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: {
              code: "VALIDATION_ERROR",
              message: "Fields 'app', 'from', 'to', and 'commit' are required",
            },
          }),
        );
        return;
      }

      const targetEnv = payload.to as Environment;

      // Validate MFA for production promotions
      const mfaVerified = payload.mfaVerified ?? false;
      if (targetEnv === "production" && !mfaVerified) {
        res.writeHead(403, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: {
              code: "AUTHORIZATION_ERROR",
              message: "MFA verification is required for production promotions",
            },
          }),
        );
        return;
      }

      // Run ABAC check for deploy action on the target environment
      const claims = {
        ...req.claims,
        mfaVerified,
      };

      const abacResult = deps.abacEngine.evaluate("deploy", targetEnv, claims, targetEnv);
      if (!abacResult.allowed) {
        res.writeHead(403, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: {
              code: "AUTHORIZATION_ERROR",
              message: abacResult.reason ?? "Promotion denied by policy",
            },
          }),
        );
        return;
      }

      // Use the deployment manager to deploy using the promoted version
      const result = await deps.deploymentManager.deploy(
        {
          app: payload.app,
          image: payload.app,
          environment: targetEnv,
          clearance: req.claims.clearance,
          mfaVerified,
        },
        claims,
      );

      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(result));
    } catch (err) {
      handleError(res, err);
    }
  })();
}
