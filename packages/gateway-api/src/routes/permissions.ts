import type { ServerResponse } from "node:http";
import type { Environment, RBACRole } from "@forge/shared";
import { ROLE_PERMISSIONS } from "@forge/shared/constants";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import type { GatewayDependencies } from "../server.js";
import { resolveRole } from "../middleware/rbac.js";

/**
 * GET /gateway/permissions
 *
 * Returns the RBAC role, clearance, accessible projects, and deployable
 * environments for the authenticated user.
 *
 * Response `200`:
 * ```json
 * {
 *   "roles": ["developer"],
 *   "clearance": "confidential",
 *   "projects": ["my-project"],
 *   "canDeployTo": ["dev"],
 *   "canAccess": ["dev-my-project"]
 * }
 * ```
 */
export function permissionsHandler(
  req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  _deps: GatewayDependencies,
  _params: Record<string, string>,
): void {
  const role: RBACRole = resolveRole(req);
  const perms = ROLE_PERMISSIONS[role];
  const department = req.claims.department ?? "engineering";
  const project = req.claims.project ?? "default";

  const response = {
    roles: [role],
    clearance: req.claims.clearance,
    projects: [project],
    canDeployTo: perms.canDeployTo,
    canAccess: perms.canDeployTo.map(
      (env: Environment) => `${env}-${department}-${project}`,
    ),
  };

  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify(response));
}
