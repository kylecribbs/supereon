import { query, queryOne } from "./db";
import type {
  ClusterRegistry,
  CreateClusterInput,
  UpdateClusterInput,
  ClusterAccess,
  GrantClusterAccessInput,
  ClusterPermission,
  WorkspaceDeployTarget,
  SetDeployTargetInput,
  DeployEnvironment,
  ClusterHealthStatus,
  NamespacePod,
  NamespaceDeployment,
  NamespaceService,
  NamespacePVC,
  NamespaceEvent,
  NamespaceStats,
} from "@/types";

// ── Slug generation ──

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 63);
}

// ── Encryption helpers (pgcrypto) ──

const ENCRYPTION_KEY = process.env.CLUSTER_CREDENTIALS_KEY ?? "forge-cluster-default-key";

async function encryptCredential(plaintext: string): Promise<string> {
  const result = await queryOne<{ encrypted: string }>(
    `SELECT public.pgp_sym_encrypt($1, $2)::text AS encrypted`,
    [plaintext, ENCRYPTION_KEY],
  );
  return result!.encrypted;
}

async function decryptCredential(encrypted: string): Promise<string> {
  const result = await queryOne<{ decrypted: string }>(
    `SELECT public.pgp_sym_decrypt($1::bytea, $2) AS decrypted`,
    [encrypted, ENCRYPTION_KEY],
  );
  return result!.decrypted;
}

// ── Cluster Registries CRUD ──

export async function listClusters(
  filter?: { is_active?: boolean; region?: string },
): Promise<ClusterRegistry[]> {
  let sql = "SELECT * FROM forge_ui.cluster_registries";
  const conditions: string[] = [];
  const params: unknown[] = [];
  let idx = 0;

  if (filter?.is_active !== undefined) {
    conditions.push(`is_active = $${++idx}`);
    params.push(filter.is_active);
  }
  if (filter?.region) {
    conditions.push(`region = $${++idx}`);
    params.push(filter.region);
  }

  if (conditions.length > 0) {
    sql += " WHERE " + conditions.join(" AND ");
  }

  sql += " ORDER BY created_at DESC";
  return query<ClusterRegistry>(sql, params);
}

export async function getCluster(id: string): Promise<ClusterRegistry | null> {
  return queryOne<ClusterRegistry>(
    "SELECT * FROM forge_ui.cluster_registries WHERE id = $1",
    [id],
  );
}

export async function getClusterBySlug(slug: string): Promise<ClusterRegistry | null> {
  return queryOne<ClusterRegistry>(
    "SELECT * FROM forge_ui.cluster_registries WHERE slug = $1",
    [slug],
  );
}

export async function createCluster(
  input: CreateClusterInput,
  userId: string,
): Promise<ClusterRegistry> {
  const slug = slugify(input.name);

  // Check slug uniqueness
  const existing = await getClusterBySlug(slug);
  if (existing) {
    throw new Error(`A cluster with slug "${slug}" already exists`);
  }

  // Encrypt credentials if provided
  let credentialsEncrypted: string | null = null;
  if (input.credentials) {
    credentialsEncrypted = await encryptCredential(input.credentials);
  }

  return queryOne<ClusterRegistry>(
    `INSERT INTO forge_ui.cluster_registries
      (name, slug, description, endpoint, credentials_encrypted, auth_type, region, tags, capabilities, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::uuid)
     RETURNING *`,
    [
      input.name,
      slug,
      input.description ?? null,
      input.endpoint,
      credentialsEncrypted,
      input.auth_type,
      input.region ?? null,
      JSON.stringify(input.tags ?? {}),
      JSON.stringify(input.capabilities ?? {}),
      userId,
    ],
  ) as Promise<ClusterRegistry>;
}

/**
 * Create a cluster without requiring a user ID (for system auto-registration).
 * Sets created_by to NULL.
 */
async function createClusterDirect(
  input: CreateClusterInput & { slug?: string },
): Promise<ClusterRegistry> {
  const slug = input.slug ?? slugify(input.name);

  const existing = await getClusterBySlug(slug);
  if (existing) {
    return existing;
  }

  let credentialsEncrypted: string | null = null;
  if (input.credentials) {
    credentialsEncrypted = await encryptCredential(input.credentials);
  }

  return queryOne<ClusterRegistry>(
    `INSERT INTO forge_ui.cluster_registries
      (name, slug, description, endpoint, credentials_encrypted, auth_type, region, tags, capabilities)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
     ON CONFLICT (slug) DO NOTHING
     RETURNING *`,
    [
      input.name,
      slug,
      input.description ?? null,
      input.endpoint,
      credentialsEncrypted,
      input.auth_type,
      input.region ?? null,
      JSON.stringify(input.tags ?? {}),
      JSON.stringify(input.capabilities ?? {}),
    ],
  ) as Promise<ClusterRegistry>;
}

export async function updateCluster(
  id: string,
  input: UpdateClusterInput,
): Promise<ClusterRegistry | null> {
  const sets: string[] = [];
  const values: unknown[] = [id];
  let idx = 1;

  if (input.name !== undefined) {
    sets.push(`name = $${++idx}`);
    values.push(input.name);
    sets.push(`slug = $${++idx}`);
    values.push(slugify(input.name));
  }
  if (input.description !== undefined) {
    sets.push(`description = $${++idx}`);
    values.push(input.description);
  }
  if (input.endpoint !== undefined) {
    sets.push(`endpoint = $${++idx}`);
    values.push(input.endpoint);
  }
  if (input.auth_type !== undefined) {
    sets.push(`auth_type = $${++idx}`);
    values.push(input.auth_type);
  }
  if (input.region !== undefined) {
    sets.push(`region = $${++idx}`);
    values.push(input.region);
  }
  if (input.credentials !== undefined) {
    const encrypted = await encryptCredential(input.credentials);
    sets.push(`credentials_encrypted = $${++idx}`);
    values.push(encrypted);
  }
  if (input.tags !== undefined) {
    sets.push(`tags = $${++idx}::jsonb`);
    values.push(JSON.stringify(input.tags));
  }
  if (input.capabilities !== undefined) {
    sets.push(`capabilities = $${++idx}::jsonb`);
    values.push(JSON.stringify(input.capabilities));
  }
  if (input.is_active !== undefined) {
    sets.push(`is_active = $${++idx}`);
    values.push(input.is_active);
  }

  if (sets.length === 0) return getCluster(id);

  sets.push(`updated_at = NOW()`);

  return queryOne<ClusterRegistry>(
    `UPDATE forge_ui.cluster_registries SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
    values,
  );
}

export async function deleteCluster(id: string): Promise<void> {
  await query("DELETE FROM forge_ui.cluster_registries WHERE id = $1", [id]);
}

// ── Cluster credentials decryption (for K8s API calls) ──

export async function getClusterCredentials(
  clusterId: string,
): Promise<string | null> {
  const cluster = await getCluster(clusterId);
  if (!cluster || !cluster.credentials_encrypted) return null;
  try {
    return await decryptCredential(cluster.credentials_encrypted);
  } catch {
    console.error(`[cluster-registry] Failed to decrypt credentials for cluster ${clusterId}`);
    return null;
  }
}

// ── Cluster Health ──

export async function updateClusterHealth(
  id: string,
  status: ClusterHealthStatus,
  message?: string,
): Promise<void> {
  await query(
    `UPDATE forge_ui.cluster_registries
     SET health_status = $2, health_last_checked = NOW(), health_message = $3, updated_at = NOW()
     WHERE id = $1`,
    [id, status, message ?? null],
  );
}

export async function checkClusterHealth(id: string): Promise<{ status: ClusterHealthStatus; message: string }> {
  const cluster = await getCluster(id);
  if (!cluster) {
    return { status: "unknown", message: "Cluster not found" };
  }

  if (!cluster.is_active) {
    await updateClusterHealth(id, "unknown", "Cluster is inactive");
    return { status: "unknown", message: "Cluster is inactive" };
  }

  try {
    const credentials = await getClusterCredentials(id);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };

    if (credentials) {
      if (cluster.auth_type === "service_account_token") {
        headers["Authorization"] = `Bearer ${credentials}`;
      } else if (cluster.auth_type === "username_password") {
        const encoded = Buffer.from(credentials).toString("base64");
        headers["Authorization"] = `Basic ${encoded}`;
      }
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    const response = await fetch(`${cluster.endpoint}/api/v1/namespaces`, {
      method: "GET",
      headers,
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (response.ok) {
      const data = await response.json();
      const nsCount = data?.items?.length ?? 0;
      await updateClusterHealth(id, "healthy", `Connected — ${nsCount} namespaces`);
      return { status: "healthy", message: `Connected — ${nsCount} namespaces` };
    } else if (response.status === 401 || response.status === 403) {
      await updateClusterHealth(id, "degraded", `Authentication issue (HTTP ${response.status})`);
      return { status: "degraded", message: `Authentication issue (HTTP ${response.status})` };
    } else {
      await updateClusterHealth(id, "unhealthy", `HTTP ${response.status} ${response.statusText}`);
      return { status: "unhealthy", message: `HTTP ${response.status} ${response.statusText}` };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    const status: ClusterHealthStatus = msg.includes("abort") || msg.includes("timeout")
      ? "degraded"
      : "unhealthy";
    await updateClusterHealth(id, status, msg.slice(0, 200));
    return { status, message: msg.slice(0, 200) };
  }
}

export async function checkAllClusterHealth(): Promise<
  Array<{ id: string; name: string; status: ClusterHealthStatus; message: string }>
> {
  const clusters = await listClusters({ is_active: true });
  const results = [];

  for (const cluster of clusters) {
    const result = await checkClusterHealth(cluster.id);
    results.push({ id: cluster.id, name: cluster.name, ...result });
  }

  return results;
}

// ── Cluster Access Control ──

export async function listClusterAccess(
  clusterId: string,
): Promise<ClusterAccess[]> {
  return query<ClusterAccess>(
    `SELECT ca.*,
       CASE
         WHEN ca.principal_type = 'user' THEN u.name
         WHEN ca.principal_type = 'group' THEN ca.principal_id
         WHEN ca.principal_type = 'workspace' THEN w.name
       END AS principal_name,
       cr.name AS cluster_name
     FROM forge_ui.cluster_access ca
     LEFT JOIN forge_ui.users u ON ca.principal_type = 'user' AND ca.principal_id = u.id::text
     LEFT JOIN forge_ui.workspaces w ON ca.principal_type = 'workspace' AND ca.principal_id = w.id::text
     LEFT JOIN forge_ui.cluster_registries cr ON ca.cluster_id = cr.id
     WHERE ca.cluster_id = $1
     ORDER BY ca.granted_at DESC`,
    [clusterId],
  );
}

export async function grantClusterAccess(
  clusterId: string,
  input: GrantClusterAccessInput,
  grantedBy: string,
): Promise<ClusterAccess> {
  return queryOne<ClusterAccess>(
    `INSERT INTO forge_ui.cluster_access (cluster_id, principal_type, principal_id, permission, granted_by)
     VALUES ($1, $2, $3, $4, $5::uuid)
     ON CONFLICT (cluster_id, principal_type, principal_id, permission)
     DO UPDATE SET granted_by = $5::uuid, granted_at = NOW()
     RETURNING *`,
    [clusterId, input.principal_type, input.principal_id, input.permission, grantedBy],
  ) as Promise<ClusterAccess>;
}

export async function revokeClusterAccess(accessId: string): Promise<void> {
  await query("DELETE FROM forge_ui.cluster_access WHERE id = $1", [accessId]);
}

export async function canUserAccessCluster(
  userId: string,
  clusterId: string,
  requiredPermission: ClusterPermission = "use",
): Promise<boolean> {
  // Check if user has direct access
  const directAccess = await queryOne<ClusterAccess>(
    `SELECT * FROM forge_ui.cluster_access
     WHERE cluster_id = $1 AND principal_type = 'user' AND principal_id = $2 AND permission = $3`,
    [clusterId, userId, requiredPermission],
  );
  if (directAccess) return true;

  // Check if user is admin (admins can access everything)
  const user = await queryOne<{ role: string }>(
    "SELECT role FROM forge_ui.users WHERE id = $1",
    [userId],
  );
  if (user?.role === "admin") return true;

  // Check workspace membership grants
  const workspaceAccess = await queryOne<ClusterAccess>(
    `SELECT ca.* FROM forge_ui.cluster_access ca
     JOIN forge_ui.workspace_members wm ON ca.principal_id = wm.workspace_id::text
     WHERE ca.cluster_id = $1
       AND ca.principal_type = 'workspace'
       AND wm.user_id = $2::uuid
       AND ca.permission = $3`,
    [clusterId, userId, requiredPermission],
  );

  return !!workspaceAccess;
}

export async function getClustersForUser(
  userId: string,
): Promise<ClusterRegistry[]> {
  // Get clusters the user can access
  const userClusters = await query<{ id: string }>(
    `SELECT DISTINCT cr.id FROM forge_ui.cluster_registries cr
     LEFT JOIN forge_ui.cluster_access ca ON ca.cluster_id = cr.id
     LEFT JOIN forge_ui.workspace_members wm ON ca.principal_type = 'workspace' AND ca.principal_id = wm.workspace_id::text
     WHERE cr.is_active = true
       AND (
         ca.principal_type = 'user' AND ca.principal_id = $1
         OR ca.principal_type = 'workspace' AND wm.user_id = $1::uuid
         OR ca.principal_type = 'group'
       )
     UNION
     SELECT cr.id FROM forge_ui.cluster_registries cr
     WHERE cr.is_active = true`,
    [userId],
  );

  // If no access controls exist, return all active clusters
  const anyAccessControls = await queryOne<{ count: string }>(
    "SELECT COUNT(*)::text as count FROM forge_ui.cluster_access",
  );

  if (parseInt(anyAccessControls?.count ?? "0") === 0) {
    return listClusters({ is_active: true });
  }

  const ids = userClusters.map((r) => r.id);
  if (ids.length === 0) return [];

  const placeholders = ids.map((_, i) => `$${i + 1}`).join(", ");
  return query<ClusterRegistry>(
    `SELECT * FROM forge_ui.cluster_registries WHERE id IN (${placeholders}) ORDER BY created_at DESC`,
    ids,
  );
}

// ── Workspace Deploy Targets ──

export async function getWorkspaceDeployTargets(
  workspaceId: string,
): Promise<WorkspaceDeployTarget[]> {
  return query<WorkspaceDeployTarget>(
    `SELECT dt.*, cr.name AS cluster_name, cr.endpoint AS cluster_endpoint, cr.health_status AS cluster_health_status
     FROM forge_ui.workspace_deploy_targets dt
     JOIN forge_ui.cluster_registries cr ON dt.cluster_id = cr.id
     WHERE dt.workspace_id = $1
     ORDER BY
       CASE dt.environment
         WHEN 'dev' THEN 1
         WHEN 'staging' THEN 2
         WHEN 'production' THEN 3
       END`,
    [workspaceId],
  );
}

export async function setDeployTarget(
  workspaceId: string,
  input: SetDeployTargetInput,
): Promise<WorkspaceDeployTarget> {
  // Generate namespace: forge-<workspace-slug>-<env>
  const workspace = await queryOne<{ slug: string }>(
    "SELECT slug FROM forge_ui.workspaces WHERE id = $1",
    [workspaceId],
  );
  const ns = input.namespace ?? `forge-${workspace?.slug ?? "unknown"}-${input.environment}`;

  return queryOne<WorkspaceDeployTarget>(
    `INSERT INTO forge_ui.workspace_deploy_targets (workspace_id, cluster_id, environment, namespace, config)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     ON CONFLICT (workspace_id, environment)
     DO UPDATE SET cluster_id = $2, namespace = $4, config = $5::jsonb, updated_at = NOW()
     RETURNING *`,
    [workspaceId, input.cluster_id, input.environment, ns, JSON.stringify(input.config ?? {})],
  ) as Promise<WorkspaceDeployTarget>;
}

export async function removeDeployTarget(
  workspaceId: string,
  environment: DeployEnvironment,
): Promise<void> {
  await query(
    "DELETE FROM forge_ui.workspace_deploy_targets WHERE workspace_id = $1 AND environment = $2",
    [workspaceId, environment],
  );
}

// ── Namespace Dashboard (K8s API calls to remote cluster) ──

export async function getNamespaceStats(
  clusterId: string,
  namespace: string,
): Promise<NamespaceStats> {
  const credentials = await getClusterCredentials(clusterId);
  const cluster = await getCluster(clusterId);
  if (!cluster) throw new Error("Cluster not found");

  const headers = buildK8sHeaders(cluster, credentials);

  const [pods, deployments, services, pvcs] = await Promise.all([
    fetchK8sResource(`${cluster.endpoint}/api/v1/namespaces/${namespace}/pods`, headers),
    fetchK8sResource(`${cluster.endpoint}/apis/apps/v1/namespaces/${namespace}/deployments`, headers),
    fetchK8sResource(`${cluster.endpoint}/api/v1/namespaces/${namespace}/services`, headers),
    fetchK8sResource(`${cluster.endpoint}/api/v1/namespaces/${namespace}/persistentvolumeclaims`, headers),
  ]);

  return {
    pods: pods?.items?.length ?? 0,
    deployments: deployments?.items?.length ?? 0,
    services: services?.items?.length ?? 0,
    pvcs: pvcs?.items?.length ?? 0,
    cpuTotal: "0m",
    memoryTotal: "0Mi",
  };
}

export async function getNamespacePods(
  clusterId: string,
  namespace: string,
): Promise<NamespacePod[]> {
  const cluster = await getCluster(clusterId);
  if (!cluster) throw new Error("Cluster not found");
  const credentials = await getClusterCredentials(clusterId);
  const headers = buildK8sHeaders(cluster, credentials);

  const data = await fetchK8sResource(
    `${cluster.endpoint}/api/v1/namespaces/${namespace}/pods`,
    headers,
  );

  return (data?.items ?? []).map((pod: any) => ({
    name: pod.metadata?.name ?? "",
    status: pod.status?.phase ?? "Unknown",
    restarts: (pod.status?.containerStatuses ?? []).reduce(
      (sum: number, cs: any) => sum + (cs.restartCount ?? 0), 0,
    ),
    cpu: null,
    memory: null,
    age: formatAge(pod.metadata?.creationTimestamp),
    containers: (pod.spec?.containers ?? []).length,
  }));
}

export async function getNamespaceDeployments(
  clusterId: string,
  namespace: string,
): Promise<NamespaceDeployment[]> {
  const cluster = await getCluster(clusterId);
  if (!cluster) throw new Error("Cluster not found");
  const credentials = await getClusterCredentials(clusterId);
  const headers = buildK8sHeaders(cluster, credentials);

  const data = await fetchK8sResource(
    `${cluster.endpoint}/apis/apps/v1/namespaces/${namespace}/deployments`,
    headers,
  );

  return (data?.items ?? []).map((dep: any) => ({
    name: dep.metadata?.name ?? "",
    replicas: dep.spec?.replicas ?? 0,
    ready: dep.status?.readyReplicas ?? 0,
    updated: dep.status?.updatedReplicas ?? 0,
    available: dep.status?.availableReplicas ?? 0,
    age: formatAge(dep.metadata?.creationTimestamp),
    images: (dep.spec?.template?.spec?.containers ?? []).map((c: any) => c.image ?? ""),
  }));
}

export async function getNamespaceServices(
  clusterId: string,
  namespace: string,
): Promise<NamespaceService[]> {
  const cluster = await getCluster(clusterId);
  if (!cluster) throw new Error("Cluster not found");
  const credentials = await getClusterCredentials(clusterId);
  const headers = buildK8sHeaders(cluster, credentials);

  const data = await fetchK8sResource(
    `${cluster.endpoint}/api/v1/namespaces/${namespace}/services`,
    headers,
  );

  return (data?.items ?? []).map((svc: any) => ({
    name: svc.metadata?.name ?? "",
    type: svc.spec?.type ?? "ClusterIP",
    clusterIP: svc.spec?.clusterIP ?? "None",
    ports: (svc.spec?.ports ?? []).map(
      (p: any) => `${p.port}:${p.targetPort}/${p.protocol ?? "TCP"}`,
    ),
    age: formatAge(svc.metadata?.creationTimestamp),
  }));
}

export async function getNamespacePVCs(
  clusterId: string,
  namespace: string,
): Promise<NamespacePVC[]> {
  const cluster = await getCluster(clusterId);
  if (!cluster) throw new Error("Cluster not found");
  const credentials = await getClusterCredentials(clusterId);
  const headers = buildK8sHeaders(cluster, credentials);

  const data = await fetchK8sResource(
    `${cluster.endpoint}/api/v1/namespaces/${namespace}/persistentvolumeclaims`,
    headers,
  );

  return (data?.items ?? []).map((pvc: any) => ({
    name: pvc.metadata?.name ?? "",
    status: pvc.status?.phase ?? "Unknown",
    capacity: pvc.status?.capacity?.storage ?? pvc.spec?.resources?.requests?.storage ?? "Unknown",
    storageClass: pvc.spec?.storageClassName ?? "default",
    age: formatAge(pvc.metadata?.creationTimestamp),
  }));
}

export async function getNamespaceEvents(
  clusterId: string,
  namespace: string,
): Promise<NamespaceEvent[]> {
  const cluster = await getCluster(clusterId);
  if (!cluster) throw new Error("Cluster not found");
  const credentials = await getClusterCredentials(clusterId);
  const headers = buildK8sHeaders(cluster, credentials);

  const data = await fetchK8sResource(
    `${cluster.endpoint}/api/v1/namespaces/${namespace}/events`,
    headers,
  );

  return (data?.items ?? [])
    .sort((a: any, b: any) =>
      new Date(b.lastTimestamp ?? b.metadata?.creationTimestamp).getTime() -
      new Date(a.lastTimestamp ?? a.metadata?.creationTimestamp).getTime(),
    )
    .slice(0, 50)
    .map((evt: any) => ({
      type: evt.type ?? "Normal",
      reason: evt.reason ?? "",
      message: evt.message ?? "",
      count: evt.count ?? 1,
      lastSeen: formatAge(evt.lastTimestamp ?? evt.metadata?.creationTimestamp),
      object: evt.involvedObject?.name ?? "",
    }));
}

export async function getNamespaceLogs(
  clusterId: string,
  namespace: string,
  podName?: string,
  tail?: number,
): Promise<string[]> {
  const cluster = await getCluster(clusterId);
  if (!cluster) throw new Error("Cluster not found");
  const credentials = await getClusterCredentials(clusterId);
  const headers = buildK8sHeaders(cluster, credentials);

  // If no pod specified, find the first pod
  if (!podName) {
    const pods = await getNamespacePods(clusterId, namespace);
    if (pods.length === 0) return ["No pods found in namespace"];
    podName = pods[0]!.name;
  }

  const tailParam = tail ? `?tailLines=${tail}` : "";
  const response = await fetch(
    `${cluster.endpoint}/api/v1/namespaces/${namespace}/pods/${podName}/log${tailParam}`,
    { headers },
  );

  if (!response.ok) {
    return [`Failed to fetch logs: HTTP ${response.status}`];
  }

  const text = await response.text();
  return text.split("\n").filter((l) => l.length > 0);
}

// ── Helpers ──

function buildK8sHeaders(
  cluster: ClusterRegistry,
  credentials: string | null,
): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  if (credentials) {
    if (cluster.auth_type === "service_account_token") {
      headers["Authorization"] = `Bearer ${credentials}`;
    } else if (cluster.auth_type === "username_password") {
      headers["Authorization"] = `Basic ${Buffer.from(credentials).toString("base64")}`;
    } else if (cluster.auth_type === "oidc") {
      headers["Authorization"] = `Bearer ${credentials}`;
    }
  }

  return headers;
}

async function fetchK8sResource(url: string, headers: Record<string, string>): Promise<any> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(url, { headers, signal: controller.signal });
    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`K8s API error: HTTP ${response.status}`);
    }

    return await response.json();
  } catch (err) {
    clearTimeout(timeout);
    throw err;
  }
}

function formatAge(timestamp: string | undefined): string {
  if (!timestamp) return "Unknown";

  const now = new Date();
  const then = new Date(timestamp);
  const diffMs = now.getTime() - then.getTime();

  if (diffMs < 60000) return "just now";
  if (diffMs < 3600000) return `${Math.floor(diffMs / 60000)}m`;
  if (diffMs < 86400000) return `${Math.floor(diffMs / 3600000)}h`;
  if (diffMs < 2592000000) return `${Math.floor(diffMs / 86400000)}d`;
  return `${Math.floor(diffMs / 2592000000)}mo`;
}

// ── OOTB: Auto-register the local (host) cluster ──

import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";

/**
 * Detect the local K8s API endpoint from kubeconfig.
 * Falls back to common defaults if detection fails.
 */
function detectLocalK8sEndpoint(): string {
  try {
    const result = execSync(
      "kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}'",
      { encoding: "utf-8", timeout: 5000, stdio: ["pipe", "pipe", "pipe"] },
    ).trim().replace(/^'(.*)'$/, "$1");
    if (result.startsWith("https://")) return result;
  } catch {
    // kubectl not available or no context
  }

  // Common defaults
  return "https://127.0.0.1:6443";
}

/**
 * Ensures the local Kubernetes cluster (where Forge itself is running)
 * is registered as a cluster registry entry. This gives users an OOTB
 * deployment target without manual configuration.
 *
 * Called during startup via the health endpoint / migrations.
 *
 * In-cluster: reads SA token + K8s API endpoint from the pod environment.
 * Local dev:  creates a "local-dev" placeholder entry.
 */
export async function ensureLocalCluster(): Promise<string | null> {
  const inCluster = !!process.env.KUBERNETES_SERVICE_HOST;

  const slug = "local";
  const name = inCluster ? "Local Cluster" : "Local Development Cluster";

  // Check if already registered (by slug)
  const existing = await queryOne<ClusterRegistry>(
    "SELECT * FROM forge_ui.cluster_registries WHERE slug = $1",
    [slug],
  );
  if (existing) {
    // Update health status if stale
    if (
      !existing.health_last_checked ||
      Date.now() - new Date(existing.health_last_checked).getTime() > 5 * 60 * 1000
    ) {
      checkClusterHealth(existing.id).catch(() => {});
    }
    return existing.id;
  }

  // Auto-detect cluster details
  let endpoint: string;
  let credentials: string | null = null;
  let authType: string;
  let region: string | null = null;

  if (inCluster) {
    const host = process.env.KUBERNETES_SERVICE_HOST!;
    const port = process.env.KUBERNETES_SERVICE_PORT || "443";
    endpoint = `https://${host}:${port}`;
    authType = "service_account_token";

    // Read the service account token from the pod filesystem
    try {
      credentials = readFileSync(
        "/var/run/secrets/kubernetes.io/serviceaccount/token",
        "utf-8",
      ).trim();
    } catch {
      console.warn("[cluster-registry] Could not read K8s SA token for local cluster");
    }

    // Read namespace for context
    try {
      const ns = readFileSync(
        "/var/run/secrets/kubernetes.io/serviceaccount/namespace",
        "utf-8",
      ).trim();
      region = ns;
    } catch {
      // ignore
    }
  } else {
    // Local dev mode — detect the active K8s cluster from kubeconfig
    endpoint = detectLocalK8sEndpoint();
    authType = "kubeconfig";
    region = "local";
  }

  try {
    const cluster = await createClusterDirect(
      {
        name,
        slug: "local",
        description: inCluster
          ? "The Kubernetes cluster where SecureAI Forge is deployed. Auto-configured on first boot."
          : "Local development cluster. Auto-configured — edit to add credentials for full functionality.",
        endpoint,
        auth_type: authType as any,
        credentials: credentials ?? undefined,
        region: region ?? undefined,
        tags: {
          "auto-registered": "true",
          "forge-managed": "true",
          environment: inCluster ? "production" : "development",
        },
        capabilities: {
          workload_types: ["deployment", "statefulset", "job", "cronjob"],
          security_boundaries: ["namespace", "networkpolicy", "resourcequota"],
          egress_options: ["egress-allow-dns", "egress-allow-model-proxy"],
        },
      },
    );

    console.log(`[cluster-registry] Auto-registered local cluster: ${cluster.id} (${name})`);

    // Trigger initial health check in background
    checkClusterHealth(cluster.id).catch(() => {});

    return cluster.id;
  } catch (err) {
    console.error("[cluster-registry] Failed to auto-register local cluster:", err);
    return null;
  }
}

/**
 * Auto-create deploy targets for all three environments pointing to the
 * local cluster. Called when a workspace is created.
 */
export async function autoCreateDeployTargets(
  workspaceId: string,
  workspaceSlug: string,
): Promise<void> {
  const localCluster = await getClusterBySlug("local");
  if (!localCluster) {
    // Try to ensure it exists first
    const clusterId = await ensureLocalCluster();
    if (!clusterId) {
      console.warn("[cluster-registry] No local cluster available, skipping auto deploy targets");
      return;
    }
  }

  const clusterId = localCluster?.id ?? (await getClusterBySlug("local"))!.id;
  const environments: DeployEnvironment[] = ["dev", "staging", "production"];

  for (const env of environments) {
    try {
      // Use workspace namespace for dev (where the agent actually runs),
      // suffixed namespaces for staging/production
      const namespace = env === "dev"
        ? `forge-${workspaceSlug}`
        : `forge-${workspaceSlug}-${env}`;
      await setDeployTarget(workspaceId, {
        cluster_id: clusterId,
        environment: env,
        namespace,
      });
    } catch (err) {
      console.warn(`[cluster-registry] Failed to auto-create ${env} deploy target:`, err);
    }
  }
}
