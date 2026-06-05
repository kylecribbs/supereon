import type { RBACRole } from "@forge/shared";
import { DEFAULT_ROLE, ROLE_PERMISSIONS } from "@forge/shared/constants";
import type { AuthenticatedRequest } from "./auth.js";

/**
 * SSO group → RBAC role mapping table.
 *
 * Users may belong to multiple groups; the **highest** privilege role
 * among their matched groups is assigned.
 */
const GROUP_ROLE_MAP: Array<{ group: string; role: RBACRole }> = [
  { group: "security-team", role: "security-admin" },
  { group: "platform-engineers", role: "platform-engineer" },
  { group: "developers", role: "developer" },
];

/**
 * Role-based access control middleware.
 *
 * Reads user claims (previously set by {@link authenticate}) and maps
 * SSO group memberships to an RBAC role.  The resolved role is attached
 * to the request as `req.role`.
 *
 * This middleware **must** run after the auth middleware.
 *
 * @param req - An authenticated incoming request.
 * @returns The resolved {@link RBACRole}.
 */
export function resolveRole(req: AuthenticatedRequest): RBACRole {
  const groups = req.claims?.groups ?? [];

  for (const mapping of GROUP_ROLE_MAP) {
    if (groups.includes(mapping.group)) {
      return mapping.role;
    }
  }

  return DEFAULT_ROLE;
}

/**
 * Check whether the user's resolved RBAC role permits a given action.
 *
 * Convenience wrapper used inside route handlers.
 *
 * @param role         - The user's RBAC role.
 * @param permission   - The permission key to check (e.g. "canDeployTo").
 * @returns Whether the role has that permission.
 */
export function hasPermission(
  role: RBACRole,
  permission: keyof typeof ROLE_PERMISSIONS[RBACRole],
): boolean {
  const perms = ROLE_PERMISSIONS[role];
  const value = perms[permission];
  if (typeof value === "boolean") return value;
  return true;
}
