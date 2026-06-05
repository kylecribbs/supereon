import type { Environment } from "./config.js";
import type { ClearanceLevel, RBACRole, UserClaims } from "./policy.js";
import type { DeploymentStatus } from "./deployment.js";

/**
 * Request payload for initiating a deployment via the API gateway.
 */
export interface DeployRequest {
  app: string;
  image: string;
  environment: Environment;
  clearance?: ClearanceLevel;
  mfaVerified?: boolean;
}

/**
 * Response returned from a deployment request.
 */
export interface DeployResponse {
  deploymentId: string;
  status: DeploymentStatus;
  url?: string;
}

/**
 * Current health and status of a deployed application.
 */
export interface StatusResponse {
  status: DeploymentStatus;
  healthy: boolean;
  latencyP99?: string;
  replicas: number;
  updatedAt: string;
}

/**
 * Permissions and capabilities for an authenticated user.
 */
export interface PermissionsResponse {
  roles: RBACRole[];
  clearance: ClearanceLevel;
  projects: string[];
  canDeployTo: Environment[];
  canAccess: string[];
}

/**
 * Payload for an ABAC policy check request.
 */
export interface ABACCheckRequest {
  action: string;
  resource: string;
  attributes: Partial<UserClaims>;
}

/**
 * The result of an ABAC policy check.
 */
export interface ABACCheckResponse {
  allowed: boolean;
  reason?: string;
  missingAttributes?: string[];
}

/**
 * A gateway request envelope carrying metadata and payload.
 */
export interface GatewayRequest {
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  path: string;
  headers: Record<string, string>;
  query?: Record<string, string>;
  body?: unknown;
  user?: UserClaims;
}

/**
 * A gateway response envelope.
 */
export interface GatewayResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
}
