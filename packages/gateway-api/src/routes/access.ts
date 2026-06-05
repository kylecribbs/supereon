import type { ServerResponse } from "node:http";
import type { AccessRequest } from "@forge/shared";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import type { GatewayDependencies } from "../server.js";
import { handleError } from "../middleware/error-handler.js";
import { resolveRole } from "../middleware/rbac.js";
import { ROLE_PERMISSIONS } from "@forge/shared/constants";

/**
 * POST /gateway/request-access
 *
 * Creates a new JIT access request.
 *
 * Request body:
 * ```json
 * { "namespace": "engineering-my-app", "duration": "4h", "reason": "Incident investigation" }
 * ```
 *
 * Response `201`:
 * ```json
 * { "id": "uuid", "userId": "...", "status": "pending", ... }
 * ```
 */
export function requestAccessHandler(
  req: AuthenticatedRequest,
  res: ServerResponse,
  body: unknown,
  deps: GatewayDependencies,
  _params: Record<string, string>,
): void {
  (async () => {
    try {
      const payload = body as { namespace?: string; duration?: string; reason?: string };
      const result = await deps.accessManager.requestAccess(
        payload.namespace ?? "",
        payload.duration ?? "",
        payload.reason ?? "",
        req.claims,
      );

      res.writeHead(201, { "content-type": "application/json" });
      res.end(JSON.stringify(result));
    } catch (err) {
      handleError(res, err);
    }
  })();
}

/**
 * GET /gateway/access-requests
 *
 * Lists access requests. If the authenticated user is a security-admin,
 * all requests are returned; otherwise only the user's own requests.
 *
 * Query params:
 * - `pending=true` — filter to only pending requests.
 */
export function listAccessRequestsHandler(
  req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  deps: GatewayDependencies,
  _params: Record<string, string>,
): void {
  (async () => {
    try {
      const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
      const pendingOnly = url.searchParams.get("pending") === "true";
      const role = resolveRole(req);

      let requests: AccessRequest[];

      if (ROLE_PERMISSIONS[role].canApproveAccess) {
        requests = await deps.accessManager.listRequests(pendingOnly);
      } else {
        requests = (await deps.accessManager.listRequests(pendingOnly))
          .filter((r) => r.userId === req.claims.sub);
      }

      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(requests));
    } catch (err) {
      handleError(res, err);
    }
  })();
}

/**
 * POST /gateway/access-requests/:id/approve
 *
 * Approves or denies a pending access request.  Only users with the
 * `canApproveAccess` permission (security-admin) may call this.
 *
 * Request body:
 * ```json
 * { "action": "approve" }
 * ```
 * or
 * ```json
 * { "action": "deny" }
 * ```
 *
 * Response `200`:
 * ```json
 * { "id": "uuid", "status": "approved", ... }
 * ```
 */
export function approveAccessRequestHandler(
  req: AuthenticatedRequest,
  res: ServerResponse,
  body: unknown,
  deps: GatewayDependencies,
  params: Record<string, string>,
): void {
  (async () => {
    try {
      const role = resolveRole(req);
      if (!ROLE_PERMISSIONS[role].canApproveAccess) {
        res.writeHead(403, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: { code: "AUTHORIZATION_ERROR", message: "Insufficient permissions to approve access requests" },
          }),
        );
        return;
      }

      const id = params["id"];
      if (!id) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: { code: "VALIDATION_ERROR", message: "Missing request ID in path" },
          }),
        );
        return;
      }

      const payload = body as { action?: string };
      const action = payload.action ?? "approve";

      let result: AccessRequest;
      if (action === "deny") {
        result = await deps.accessManager.denyRequest(id, req.claims.sub);
      } else {
        result = await deps.accessManager.approveRequest(id, req.claims.sub);
      }

      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(result));
    } catch (err) {
      handleError(res, err);
    }
  })();
}
