import { randomUUID } from "node:crypto";
import pg from "pg";
import type {
  DeploymentResult,
  DeploymentSpec,
  AccessRequest,
  ComplianceStatus,
  Environment,
} from "@forge/shared";
import type { Store } from "./types.js";

/**
 * PostgreSQL-backed implementation of the {@link Store} interface.
 *
 * Data is persisted in three tables:
 * - `gateway_deployments`
 * - `gateway_access_requests`
 * - `gateway_compliance`
 *
 * Each row stores the entity as a JSONB blob alongside an id primary key
 * and timestamp columns for ordering and freshness checks.
 *
 * @remarks
 * This store gracefully handles concurrent access via PostgreSQL's ACID
 * guarantees.  Connection pooling is configured with a max of 10 concurrent
 * clients.
 */
export class PgStore implements Store {
  private pool: pg.Pool;

  constructor(connectionString: string) {
    this.pool = new pg.Pool({ connectionString, max: 10 });
  }

  /**
   * Ensure all required tables exist.  Safe to call multiple times
   * (uses `CREATE TABLE IF NOT EXISTS`).
   */
  async initialize(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS gateway_deployments (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS gateway_access_requests (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS gateway_compliance (
        app_name TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS audit_gateway_requests (
        id SERIAL PRIMARY KEY,
        timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        user_id TEXT NOT NULL,
        action TEXT NOT NULL,
        resource TEXT NOT NULL,
        result TEXT NOT NULL,
        details JSONB DEFAULT '{}'::jsonb,
        source_ip TEXT DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_gateway_requests (timestamp);
      CREATE INDEX IF NOT EXISTS idx_audit_user_id ON audit_gateway_requests (user_id);
      CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_gateway_requests (action);
      CREATE TABLE IF NOT EXISTS gateway_clusters (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS gateway_deploy_targets (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS compliance_checks (
        id SERIAL PRIMARY KEY,
        control_id TEXT NOT NULL,
        control_name TEXT NOT NULL,
        status TEXT NOT NULL,
        last_checked TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        evidence JSONB DEFAULT '[]'::jsonb,
        drift_detected BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_compliance_control_id ON compliance_checks (control_id);
      CREATE INDEX IF NOT EXISTS idx_compliance_last_checked ON compliance_checks (last_checked);
    `);
  }

  /** Release all pool connections. */
  async close(): Promise<void> {
    await this.pool.end();
  }

  // ── Deployments ──────────────────────────────────────────────

  async createDeployment(spec: DeploymentSpec): Promise<DeploymentResult> {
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

    await this.pool.query(
      `INSERT INTO gateway_deployments (id, data) VALUES ($1, $2)`,
      [id, JSON.stringify(result)],
    );
    return result;
  }

  async getDeployment(id: string): Promise<DeploymentResult | null> {
    const { rows } = await this.pool.query(
      `SELECT data FROM gateway_deployments WHERE id = $1`,
      [id],
    );
    if (rows.length === 0) return null;
    return rows[0]!.data as DeploymentResult;
  }

  async updateDeployment(
    id: string,
    update: Partial<DeploymentResult>,
  ): Promise<void> {
    const existing = await this.getDeployment(id);
    if (!existing) {
      throw new Error(`Deployment not found: ${id}`);
    }
    const merged = {
      ...existing,
      ...update,
      updatedAt: new Date().toISOString(),
    };
    await this.pool.query(
      `UPDATE gateway_deployments SET data = $1, updated_at = NOW() WHERE id = $2`,
      [JSON.stringify(merged), id],
    );
  }

  async listDeployments(appName?: string): Promise<DeploymentResult[]> {
    if (appName) {
      const { rows } = await this.pool.query(
        `SELECT data FROM gateway_deployments WHERE data->>'appName' = $1 ORDER BY created_at DESC`,
        [appName],
      );
      return rows.map((r) => r.data as DeploymentResult);
    }
    const { rows } = await this.pool.query(
      `SELECT data FROM gateway_deployments ORDER BY created_at DESC`,
    );
    return rows.map((r) => r.data as DeploymentResult);
  }

  // ── Access requests ──────────────────────────────────────────

  async createAccessRequest(
    req: Omit<AccessRequest, "id" | "status" | "requestedAt">,
  ): Promise<AccessRequest> {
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

    await this.pool.query(
      `INSERT INTO gateway_access_requests (id, data) VALUES ($1, $2)`,
      [id, JSON.stringify(record)],
    );
    return record;
  }

  async getAccessRequest(id: string): Promise<AccessRequest | null> {
    const { rows } = await this.pool.query(
      `SELECT data FROM gateway_access_requests WHERE id = $1`,
      [id],
    );
    if (rows.length === 0) return null;
    return rows[0]!.data as AccessRequest;
  }

  async listAccessRequests(pending?: boolean): Promise<AccessRequest[]> {
    let query: string;
    if (pending) {
      query = `SELECT data FROM gateway_access_requests WHERE data->>'status' = 'pending' ORDER BY created_at DESC`;
    } else {
      query = `SELECT data FROM gateway_access_requests ORDER BY created_at DESC`;
    }
    const { rows } = await this.pool.query(query);
    return rows.map((r) => r.data as AccessRequest);
  }

  async updateAccessRequest(
    id: string,
    update: Partial<AccessRequest>,
  ): Promise<void> {
    const existing = await this.getAccessRequest(id);
    if (!existing) {
      throw new Error(`Access request not found: ${id}`);
    }
    const merged = { ...existing, ...update };
    await this.pool.query(
      `UPDATE gateway_access_requests SET data = $1 WHERE id = $2`,
      [JSON.stringify(merged), id],
    );
  }

  // ── Compliance ───────────────────────────────────────────────

  async getComplianceStatus(appName: string): Promise<ComplianceStatus> {
    const { rows } = await this.pool.query(
      `SELECT data FROM gateway_compliance WHERE app_name = $1`,
      [appName],
    );
    if (rows.length > 0) {
      return rows[0]!.data as ComplianceStatus;
    }
    // Return a default baseline when no data has been written yet.
    return {
      appName,
      environment: "dev" as Environment,
      impact: "low" as const,
      totalControls: 0,
      implemented: 0,
      partial: 0,
      planned: 0,
      notApplicable: 0,
      driftDetected: false,
    };
  }

  // ── Cluster Registry ─────────────────────────────────────────

  async createCluster(spec: any): Promise<any> {
    const id = randomUUID();
    const now = new Date().toISOString();
    const record = { id, ...spec, createdAt: now, updatedAt: now };
    await this.pool.query(
      `INSERT INTO gateway_clusters (id, data) VALUES ($1, $2)`,
      [id, JSON.stringify(record)],
    );
    return record;
  }

  async getCluster(id: string): Promise<any | null> {
    const { rows } = await this.pool.query(
      `SELECT data FROM gateway_clusters WHERE id = $1`,
      [id],
    );
    if (rows.length === 0) return null;
    return rows[0]!.data;
  }

  async listClusters(filter?: { is_active?: boolean }): Promise<any[]> {
    if (filter?.is_active !== undefined) {
      const { rows } = await this.pool.query(
        `SELECT data FROM gateway_clusters WHERE data->>'is_active' = $1 ORDER BY created_at DESC`,
        [String(filter.is_active)],
      );
      return rows.map((r) => r.data);
    }
    const { rows } = await this.pool.query(
      `SELECT data FROM gateway_clusters ORDER BY created_at DESC`,
    );
    return rows.map((r) => r.data);
  }

  async updateCluster(id: string, update: any): Promise<any | null> {
    const existing = await this.getCluster(id);
    if (!existing) return null;
    const merged = { ...existing, ...update, updatedAt: new Date().toISOString() };
    await this.pool.query(
      `UPDATE gateway_clusters SET data = $1, updated_at = NOW() WHERE id = $2`,
      [JSON.stringify(merged), id],
    );
    return merged;
  }

  async deleteCluster(id: string): Promise<void> {
    await this.pool.query(`DELETE FROM gateway_clusters WHERE id = $1`, [id]);
  }

  // ── Deploy Targets ───────────────────────────────────────────

  async createDeployTarget(spec: any): Promise<any> {
    const id = randomUUID();
    const now = new Date().toISOString();
    const record = { id, ...spec, createdAt: now, updatedAt: now };
    await this.pool.query(
      `INSERT INTO gateway_deploy_targets (id, data) VALUES ($1, $2)`,
      [id, JSON.stringify(record)],
    );
    return record;
  }

  async getDeployTarget(id: string): Promise<any | null> {
    const { rows } = await this.pool.query(
      `SELECT data FROM gateway_deploy_targets WHERE id = $1`,
      [id],
    );
    if (rows.length === 0) return null;
    return rows[0]!.data;
  }

  async listDeployTargets(filter?: { workspace_id?: string; cluster_id?: string }): Promise<any[]> {
    const conditions: string[] = [];
    const params: string[] = [];
    let idx = 1;
    if (filter?.workspace_id) {
      conditions.push(`data->>'workspace_id' = $${idx++}`);
      params.push(filter.workspace_id);
    }
    if (filter?.cluster_id) {
      conditions.push(`data->>'cluster_id' = $${idx++}`);
      params.push(filter.cluster_id);
    }
    let query = `SELECT data FROM gateway_deploy_targets`;
    if (conditions.length > 0) {
      query += ` WHERE ${conditions.join(" AND ")}`;
    }
    query += ` ORDER BY created_at DESC`;
    const { rows } = await this.pool.query(query, params);
    return rows.map((r) => r.data);
  }

  async updateDeployTarget(id: string, update: any): Promise<any | null> {
    const existing = await this.getDeployTarget(id);
    if (!existing) return null;
    const merged = { ...existing, ...update, updatedAt: new Date().toISOString() };
    await this.pool.query(
      `UPDATE gateway_deploy_targets SET data = $1, updated_at = NOW() WHERE id = $2`,
      [JSON.stringify(merged), id],
    );
    return merged;
  }

  async deleteDeployTarget(id: string): Promise<void> {
    await this.pool.query(`DELETE FROM gateway_deploy_targets WHERE id = $1`, [id]);
  }

  async updateComplianceStatus(
    appName: string,
    status: Partial<ComplianceStatus>,
  ): Promise<void> {
    const existing = await this.getComplianceStatus(appName);
    const merged: ComplianceStatus = {
      appName,
      environment: status.environment ?? existing.environment,
      impact: status.impact ?? existing.impact,
      totalControls: status.totalControls ?? existing.totalControls,
      implemented: status.implemented ?? existing.implemented,
      partial: status.partial ?? existing.partial,
      planned: status.planned ?? existing.planned,
      notApplicable: status.notApplicable ?? existing.notApplicable,
      driftDetected: status.driftDetected ?? existing.driftDetected,
    };

    await this.pool.query(
      `INSERT INTO gateway_compliance (app_name, data)
       VALUES ($1, $2)
       ON CONFLICT (app_name)
       DO UPDATE SET data = $2, updated_at = NOW()`,
      [appName, JSON.stringify(merged)],
    );
  }
}
