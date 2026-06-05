import type { Environment } from "./config.js";
import type { ResourceRequirements } from "./config.js";
import type { UserClaims } from "./policy.js";

/**
 * Possible states of a deployment throughout its lifecycle.
 */
export type DeploymentStatus = "pending" | "building" | "scanning" | "deploying" | "running" | "failed" | "rolled_back";

/**
 * The specification for a single application deployment.
 */
export interface DeploymentSpec {
  appName: string;
  image: string;
  tag: string;
  environment: Environment;
  namespace: string;
  replicas: number;
  resources: ResourceRequirements;
  claims?: UserClaims;
}

/**
 * The result returned after a deployment request is processed.
 */
export interface DeploymentResult {
  deploymentId: string;
  appName: string;
  environment: Environment;
  status: DeploymentStatus;
  url?: string;
  createdAt: string;
  updatedAt: string;
  error?: string;
}

/**
 * A request to promote a deployment from one environment to another.
 */
export interface PromotionRequest {
  appName: string;
  from: Environment;
  to: Environment;
  commit: string;
  requestedBy: string;
  reason?: string;
  mfaVerified: boolean;
}
