import type { ServerResponse } from "node:http";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import type { GatewayDependencies } from "../server.js";
import { handleError } from "../middleware/error-handler.js";

/**
 * POST /gateway/libraries/request-approval
 *
 * Creates a library approval request.  When the request is approved,
 * the library is added to the approved-libs ConfigMap.
 *
 * Request body:
 * ```json
 * { "packageName": "langchain", "version": "0.3.0", "reason": "Need LangChain for RAG pipeline" }
 * ```
 *
 * Response `201`:
 * ```json
 * { "id": "uuid", "packageName": "langchain", "status": "pending", ... }
 * ```
 */
export function requestLibraryApprovalHandler(
  req: AuthenticatedRequest,
  res: ServerResponse,
  body: unknown,
  deps: GatewayDependencies,
  _params: Record<string, string>,
): void {
  (async () => {
    try {
      const payload = body as {
        packageName?: string;
        version?: string;
        reason?: string;
      };

      if (!payload.packageName?.trim()) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: {
              code: "VALIDATION_ERROR",
              message: "Field 'packageName' is required",
            },
          }),
        );
        return;
      }

      if (!payload.reason?.trim()) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: {
              code: "VALIDATION_ERROR",
              message: "Field 'reason' is required",
            },
          }),
        );
        return;
      }

      // Reuse the access-manager to create a pending approval request.
      // The operator watches for approved requests and updates the
      // approved-libs ConfigMap accordingly.
      const result = await deps.accessManager.requestAccess(
        "library-registry",
        "permanent",
        `Library approval: ${payload.packageName}${payload.version ? `@${payload.version}` : ""} — ${payload.reason}`,
        req.claims,
      );

      res.writeHead(201, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          id: result.id,
          packageName: payload.packageName,
          version: payload.version ?? "latest",
          reason: payload.reason,
          status: result.status,
          requestedAt: result.requestedAt,
        }),
      );
    } catch (err) {
      handleError(res, err);
    }
  })();
}
