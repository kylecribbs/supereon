import { randomUUID } from "node:crypto";
import type {
  DeploymentResult,
  DeploymentSpec,
  AccessRequest,
  ComplianceStatus,
  Environment,
} from "@forge/shared";
import type { Store } from "./types.js";

/**
 * In-memory implementation of the {@link Store} interface.
 *
 * All data lives in plain Maps and is **not** persisted across restarts.
 * This is suitable for development, unit tests, and single-replica demos.
 *
 * @remarks
 * Every mutation generates a random delay (1-5 ms) to simulate I/O latency.
 */
export class MemoryStore implements Store {
  private readonly deployments = new Map<string, DeploymentResult>();
  private readonly accessRequests = new Map<string, AccessRequest>();
  private readonly complianceStatuses = new Map<string, ComplianceStatus>();
  private readonly clusters = new Map<string, any>();
  private readonly deployTargets = new Map<string, any>();

  // ── Deployments ──────────────────────────────────────────────

  async createDeployment(spec: DeploymentSpec): Promise<DeploymentResult> {
    await this.simulateLatency();
    const id = randomUUID();
    const now = new Date().toISOString();
    const result: DeploymentResult = {
      deploymentId: id,
      appName: spec.appName,
      environment: spec.environment,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };
    this.deployments.set(id, result);
    return result;
  }

  async getDeployment(id: string): Promise<DeploymentResult | null> {
    await this.simulateLatency();
    return this.deployments.get(id) ?? null;
  }

  async updateDeployment(id: string, update: Partial<DeploymentResult>): Promise<void> {
    await this.simulateLatency();
    const existing = this.deployments.get(id);
    if (!existing) {
      throw new Error(`Deployment not found: ${id}`);
    }
    this.deployments.set(id, {
      ...existing,
      ...update,
      updatedAt: new Date().toISOString(),
    });
  }

  async listDeployments(appName?: string): Promise<DeploymentResult[]> {
    await this.simulateLatency();
    const all = Array.from(this.deployments.values());
    if (appName) {
      return all.filter((d) => d.appName === appName);
    }
    return all;
  }

  // ── Access requests ──────────────────────────────────────────

  async createAccessRequest(
    req: Omit<AccessRequest, "id" | "status" | "requestedAt">,
  ): Promise<AccessRequest> {
    await this.simulateLatency();
    const id = randomUUID();
    const now = new Date().toISOString();
    const record: AccessRequest = {
      id,
      userId: req.userId,
      namespace: req.namespace,
      duration: req.duration,
      reason: req.reason,
      status: "pending",
      requestedAt: now,
    };
    this.accessRequests.set(id, record);
    return record;
  }

  async getAccessRequest(id: string): Promise<AccessRequest | null> {
    await this.simulateLatency();
    return this.accessRequests.get(id) ?? null;
  }

  async listAccessRequests(pending?: boolean): Promise<AccessRequest[]> {
    await this.simulateLatency();
    const all = Array.from(this.accessRequests.values()).sort(
      (a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime(),
    );
    if (pending) {
      return all.filter((r) => r.status === "pending");
    }
    return all;
  }

  async updateAccessRequest(id: string, update: Partial<AccessRequest>): Promise<void> {
    await this.simulateLatency();
    const existing = this.accessRequests.get(id);
    if (!existing) {
      throw new Error(`Access request not found: ${id}`);
    }
    this.accessRequests.set(id, { ...existing, ...update });
  }

  // ── Compliance ───────────────────────────────────────────────

  async getComplianceStatus(appName: string): Promise<ComplianceStatus> {
    await this.simulateLatency();
    const existing = this.complianceStatuses.get(appName);
    if (existing) return existing;

    // Return a default baseline when no data has been written yet.
    return {
      appName,
      environment: "dev" as Environment,
      impact: "low",
      totalControls: 0,
      implemented: 0,
      partial: 0,
      planned: 0,
      notApplicable: 0,
      driftDetected: false,
    };
  }

  async updateComplianceStatus(appName: string, status: Partial<ComplianceStatus>): Promise<void> {
    await this.simulateLatency();
    const existing = this.complianceStatuses.get(appName);
    this.complianceStatuses.set(appName, {
      ...(existing ?? {
        appName,
        environment: "dev" as Environment,
        impact: "low",
        totalControls: 0,
        implemented: 0,
        partial: 0,
        planned: 0,
        notApplicable: 0,
        driftDetected: false,
      }),
      ...status,
    });
  }

  // ── Cluster Registry ─────────────────────────────────────────

  async createCluster(spec: any): Promise<any> {
    await this.simulateLatency();
    const id = randomUUID();
    const now = new Date().toISOString();
    const record = { id, ...spec, createdAt: now, updatedAt: now };
    this.clusters.set(id, record);
    return record;
  }

  async getCluster(id: string): Promise<any | null> {
    await this.simulateLatency();
    return this.clusters.get(id) ?? null;
  }

  async listClusters(filter?: { is_active?: boolean }): Promise<any[]> {
    await this.simulateLatency();
    const all = Array.from(this.clusters.values());
    if (filter?.is_active !== undefined) {
      return all.filter((c) => c.is_active === filter.is_active);
    }
    return all;
  }

  async updateCluster(id: string, update: any): Promise<any | null> {
    await this.simulateLatency();
    const existing = this.clusters.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...update, updatedAt: new Date().toISOString() };
    this.clusters.set(id, updated);
    return updated;
  }

  async deleteCluster(id: string): Promise<void> {
    await this.simulateLatency();
    this.clusters.delete(id);
  }

  // ── Deploy Targets ───────────────────────────────────────────

  async createDeployTarget(spec: any): Promise<any> {
    await this.simulateLatency();
    const id = randomUUID();
    const now = new Date().toISOString();
    const record = { id, ...spec, createdAt: now, updatedAt: now };
    this.deployTargets.set(id, record);
    return record;
  }

  async getDeployTarget(id: string): Promise<any | null> {
    await this.simulateLatency();
    return this.deployTargets.get(id) ?? null;
  }

  async listDeployTargets(filter?: { workspace_id?: string; cluster_id?: string }): Promise<any[]> {
    await this.simulateLatency();
    let all = Array.from(this.deployTargets.values());
    if (filter?.workspace_id) {
      all = all.filter((t) => t.workspace_id === filter.workspace_id);
    }
    if (filter?.cluster_id) {
      all = all.filter((t) => t.cluster_id === filter.cluster_id);
    }
    return all;
  }

  async updateDeployTarget(id: string, update: any): Promise<any | null> {
    await this.simulateLatency();
    const existing = this.deployTargets.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...update, updatedAt: new Date().toISOString() };
    this.deployTargets.set(id, updated);
    return updated;
  }

  async deleteDeployTarget(id: string): Promise<void> {
    await this.simulateLatency();
    this.deployTargets.delete(id);
  }

  // ── Helpers ──────────────────────────────────────────────────

  /**
   * Simulates a short, random I/O delay to make async behaviour testable.
   */
  private async simulateLatency(): Promise<void> {
    const ms = Math.floor(Math.random() * 5) + 1;
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
