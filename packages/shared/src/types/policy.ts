import type { Environment } from "./config.js";

/**
 * Data clearance levels in ascending order of sensitivity.
 */
export type ClearanceLevel = "public" | "internal" | "confidential" | "CUI" | "classified";

/**
 * Built-in RBAC roles supported by Forge.
 */
export type RBACRole = "viewer" | "developer" | "platform-engineer" | "security-admin";

/**
 * Policy enforcement mode.
 */
export type PolicyMode = "warning" | "enforce" | "strict";

/**
 * An attribute-based access control (ABAC) policy definition.
 */
export interface ABACPolicy {
  id: string;
  name: string;
  description: string;
  environment: Environment[];
  rules: ABACRule[];
}

/**
 * A single ABAC rule combining an action, resource, and set of conditions.
 */
export interface ABACRule {
  action: string;
  resource: string;
  conditions: ABACCondition[];
  effect: "allow" | "deny";
}

/**
 * A condition evaluated during an ABAC policy check.
 */
export interface ABACCondition {
  attribute: string;
  operator: "eq" | "ne" | "in" | "gte" | "lte" | "contains";
  value: string | string[] | boolean | number;
}

/**
 * A request for temporary elevated access to a namespace.
 */
export interface AccessRequest {
  id: string;
  userId: string;
  namespace: string;
  duration: string;
  reason: string;
  status: "pending" | "approved" | "denied" | "expired" | "revoked";
  requestedAt: string;
  approvedBy?: string;
  approvedAt?: string;
  expiresAt?: string;
}

/**
 * Claims extracted from an authenticated user session.
 */
export interface UserClaims {
  sub: string;
  email: string;
  groups: string[];
  clearance: ClearanceLevel;
  department: string;
  project?: string;
  mfaVerified: boolean;
}
