import type { RBACRole, ClearanceLevel } from "../types/policy.js";
import type { Environment } from "../types/config.js";

/**
 * Permissions associated with a single RBAC role.
 */
export interface RolePermissions {
  /** Environments this role can deploy to. */
  canDeployTo: Environment[];
  /** Whether this role can manage secrets. */
  canManageSecrets: boolean;
  /** Whether this role can modify policies. */
  canModifyPolicies: boolean;
  /** Whether this role can view audit logs. */
  canViewAuditLogs: boolean;
  /** Whether this role can approve access requests. */
  canApproveAccess: boolean;
  /** The maximum clearance level this role is allowed to access. */
  maxClearance: ClearanceLevel;
  /** Whether this role can manage the model registry. */
  canManageModels: boolean;
  /** Whether this role can promote deployments across environments. */
  canPromote: boolean;
}

/**
 * RBAC role definitions with associated permission sets.
 */
export const ROLE_PERMISSIONS: Record<RBACRole, RolePermissions> = {
  viewer: {
    canDeployTo: [],
    canManageSecrets: false,
    canModifyPolicies: false,
    canViewAuditLogs: true,
    canApproveAccess: false,
    maxClearance: "internal",
    canManageModels: false,
    canPromote: false,
  },
  developer: {
    canDeployTo: ["dev"],
    canManageSecrets: false,
    canModifyPolicies: false,
    canViewAuditLogs: false,
    canApproveAccess: false,
    maxClearance: "confidential",
    canManageModels: false,
    canPromote: false,
  },
  "platform-engineer": {
    canDeployTo: ["dev", "staging"],
    canManageSecrets: true,
    canModifyPolicies: false,
    canViewAuditLogs: true,
    canApproveAccess: false,
    maxClearance: "CUI",
    canManageModels: true,
    canPromote: true,
  },
  "security-admin": {
    canDeployTo: ["dev", "staging", "production"],
    canManageSecrets: true,
    canModifyPolicies: true,
    canViewAuditLogs: true,
    canApproveAccess: true,
    maxClearance: "classified",
    canManageModels: true,
    canPromote: true,
  },
};

/**
 * Human-readable labels for each role.
 */
export const ROLE_LABELS: Record<RBACRole, string> = {
  viewer: "Viewer",
  developer: "Developer",
  "platform-engineer": "Platform Engineer",
  "security-admin": "Security Admin",
};

/**
 * Default role assigned to new users.
 */
export const DEFAULT_ROLE: RBACRole = "viewer";

/**
 * Checks whether a role has permission to deploy to a specific environment.
 *
 * @param role - The RBAC role.
 * @param environment - The target environment.
 * @returns `true` if the role can deploy to that environment.
 */
export function canDeployTo(role: RBACRole, environment: Environment): boolean {
  return (ROLE_PERMISSIONS[role].canDeployTo as readonly Environment[]).includes(environment);
}

/**
 * Returns all roles that have deploy access to a given environment.
 *
 * @param environment - The target environment.
 * @returns An array of RBAC roles.
 */
export function rolesWithDeployAccess(environment: Environment): RBACRole[] {
  const result: RBACRole[] = [];
  for (const [role, perms] of Object.entries(ROLE_PERMISSIONS)) {
    if ((perms.canDeployTo as readonly Environment[]).includes(environment)) {
      result.push(role as RBACRole);
    }
  }
  return result;
}
