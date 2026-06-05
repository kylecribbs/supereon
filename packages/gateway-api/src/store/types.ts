import type {
  DeploymentResult,
  DeploymentSpec,
  AccessRequest,
  ComplianceStatus,
} from "@forge/shared";

/**
 * Persistence contract used by all gateway services.
 *
 * Implementations can be backed by an in-memory map (development),
 * a Kubernetes CRD client, or a relational database (production).
 */
export interface Store {
  // ── Deployments ──────────────────────────────────────────────

  /** Persist a new deployment record. */
  createDeployment(spec: DeploymentSpec): Promise<DeploymentResult>;

  /** Retrieve a single deployment by its unique ID. */
  getDeployment(id: string): Promise<DeploymentResult | null>;

  /** Apply a partial update to an existing deployment. */
  updateDeployment(id: string, update: Partial<DeploymentResult>): Promise<void>;

  /** List all deployments, optionally filtered by application name. */
  listDeployments(appName?: string): Promise<DeploymentResult[]>;

  // ── Access requests ──────────────────────────────────────────

  /** Create a new JIT access request. */
  createAccessRequest(req: Omit<AccessRequest, "id" | "status" | "requestedAt">): Promise<AccessRequest>;

  /** Retrieve a single access request by ID. */
  getAccessRequest(id: string): Promise<AccessRequest | null>;

  /** List access requests, optionally filtering to only pending ones. */
  listAccessRequests(pending?: boolean): Promise<AccessRequest[]>;

  /** Apply a partial update to an access request (e.g. approve / deny). */
  updateAccessRequest(id: string, update: Partial<AccessRequest>): Promise<void>;

  // ── Compliance ───────────────────────────────────────────────

  /** Retrieve the latest compliance snapshot for an application. */
  getComplianceStatus(appName: string): Promise<ComplianceStatus>;

  /** Upsert compliance status data for an application. */
  updateComplianceStatus(appName: string, status: Partial<ComplianceStatus>): Promise<void>;

  // ── Cluster Registry ─────────────────────────────────────────

  /** Register a new Kubernetes cluster. */
  createCluster(spec: any): Promise<any>;

  /** Retrieve a single cluster by its unique ID. */
  getCluster(id: string): Promise<any | null>;

  /** List all clusters, optionally filtered by active status. */
  listClusters(filter?: { is_active?: boolean }): Promise<any[]>;

  /** Apply a partial update to an existing cluster record. */
  updateCluster(id: string, update: any): Promise<any | null>;

  /** Remove a cluster record permanently. */
  deleteCluster(id: string): Promise<void>;

  // ── Deploy Targets ───────────────────────────────────────────

  /** Bind a workspace environment to a cluster namespace. */
  createDeployTarget(spec: any): Promise<any>;

  /** Retrieve a single deploy target by its unique ID. */
  getDeployTarget(id: string): Promise<any | null>;

  /** List deploy targets, optionally filtered by workspace or cluster. */
  listDeployTargets(filter?: { workspace_id?: string; cluster_id?: string }): Promise<any[]>;

  /** Apply a partial update to an existing deploy target. */
  updateDeployTarget(id: string, update: any): Promise<any | null>;

  /** Remove a deploy target permanently. */
  deleteDeployTarget(id: string): Promise<void>;
}
