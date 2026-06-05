import type { ServerResponse } from "node:http";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import type { GatewayDependencies } from "../server.js";
import { handleError } from "../middleware/error-handler.js";

// ── Helpers ─────────────────────────────────────────────────────

/**
 * Masks sensitive credential fields from a cluster object before
 * returning it to the caller.
 */
function maskCredentials(cluster: any): any {
  if (!cluster) return cluster;
  const { credentials, ...rest } = cluster;
  return rest;
}

/**
 * Extracts query parameters from a request URL.
 */
function getQueryParams(req: AuthenticatedRequest): URLSearchParams {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  return url.searchParams;
}

// ── Cluster Handlers ────────────────────────────────────────────

/**
 * GET /gateway/clusters
 *
 * Lists all registered Kubernetes clusters.  Credential fields are
 * masked in every response.
 *
 * Query params:
 * - `is_active` — filter by active status (`true` / `false`).
 *
 * Response `200`:
 * ```json
 * { "data": [ { "id": "uuid", "name": "prod-cluster", ... } ] }
 * ```
 */
export function listClustersHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  deps: GatewayDependencies,
  _params: Record<string, string>,
): void {
  (async () => {
    try {
      const clusters = await deps.store.listClusters();
      const masked = clusters.map(maskCredentials);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: masked }));
    } catch (err) {
      handleError(res, err);
    }
  })();
}

/**
 * POST /gateway/clusters
 *
 * Registers a new Kubernetes cluster.
 *
 * Request body:
 * ```json
 * {
 *   "name": "prod-cluster",
 *   "endpoint": "https://k8s.example.com:6443",
 *   "credentials": { ... },
 *   "region": "us-east-1",
 *   "tags": { "env": "prod" },
 *   "capabilities": ["deployment", "statefulset"],
 *   "is_active": true
 * }
 * ```
 *
 * Required fields: `name`, `endpoint`.
 *
 * Response `201`:
 * ```json
 * { "data": { "id": "uuid", "name": "prod-cluster", ... } }
 * ```
 */
export function createClusterHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  body: unknown,
  deps: GatewayDependencies,
  _params: Record<string, string>,
): void {
  (async () => {
    try {
      const payload = body as Record<string, unknown>;
      if (!payload.name || !payload.endpoint) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: { code: "VALIDATION_ERROR", message: "Missing required fields: name, endpoint" },
          }),
        );
        return;
      }
      const cluster = await deps.store.createCluster(payload);
      res.writeHead(201, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: maskCredentials(cluster) }));
    } catch (err) {
      handleError(res, err);
    }
  })();
}

/**
 * GET /gateway/clusters/:id
 *
 * Retrieves a single cluster by its unique ID.  Credentials are masked.
 *
 * Response `200`:
 * ```json
 * { "data": { "id": "uuid", "name": "prod-cluster", ... } }
 * ```
 */
export function getClusterHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  deps: GatewayDependencies,
  params: Record<string, string>,
): void {
  (async () => {
    try {
      const id = params["id"];
      if (!id) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: { code: "VALIDATION_ERROR", message: "Missing cluster ID in path" },
          }),
        );
        return;
      }
      const cluster = await deps.store.getCluster(id);
      if (!cluster) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: { code: "NOT_FOUND", message: `Cluster not found: ${id}` },
          }),
        );
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: maskCredentials(cluster) }));
    } catch (err) {
      handleError(res, err);
    }
  })();
}

/**
 * PUT /gateway/clusters/:id
 *
 * Updates an existing cluster record.  Fields not included in the
 * request body are preserved.  Credentials are masked in the response.
 *
 * Response `200`:
 * ```json
 * { "data": { "id": "uuid", "name": "prod-cluster", ... } }
 * ```
 */
export function updateClusterHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  body: unknown,
  deps: GatewayDependencies,
  params: Record<string, string>,
): void {
  (async () => {
    try {
      const id = params["id"];
      if (!id) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: { code: "VALIDATION_ERROR", message: "Missing cluster ID in path" },
          }),
        );
        return;
      }
      const update = body as Record<string, unknown>;
      const cluster = await deps.store.updateCluster(id, update);
      if (!cluster) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: { code: "NOT_FOUND", message: `Cluster not found: ${id}` },
          }),
        );
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: maskCredentials(cluster) }));
    } catch (err) {
      handleError(res, err);
    }
  })();
}

/**
 * DELETE /gateway/clusters/:id
 *
 * Permanently removes a cluster record.
 *
 * Response `200`:
 * ```json
 * { "data": { "id": "uuid" } }
 * ```
 */
export function deleteClusterHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  deps: GatewayDependencies,
  params: Record<string, string>,
): void {
  (async () => {
    try {
      const id = params["id"];
      if (!id) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: { code: "VALIDATION_ERROR", message: "Missing cluster ID in path" },
          }),
        );
        return;
      }
      await deps.store.deleteCluster(id);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: { id } }));
    } catch (err) {
      handleError(res, err);
    }
  })();
}

/**
 * POST /gateway/clusters/:id/health
 *
 * Performs a health check against the cluster's API endpoint.
 * This is a lightweight connectivity probe — it attempts to reach
 * the cluster endpoint and returns reachability status.
 *
 * Response `200`:
 * ```json
 * { "data": { "cluster_id": "uuid", "reachable": true, "status": "green" } }
 * ```
 *
 * Possible status values: `green` (reachable), `red` (unreachable).
 */
export function checkClusterHealthHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  deps: GatewayDependencies,
  params: Record<string, string>,
): void {
  (async () => {
    try {
      const id = params["id"];
      if (!id) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: { code: "VALIDATION_ERROR", message: "Missing cluster ID in path" },
          }),
        );
        return;
      }
      const cluster = await deps.store.getCluster(id);
      if (!cluster) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: { code: "NOT_FOUND", message: `Cluster not found: ${id}` },
          }),
        );
        return;
      }
      // Attempt a lightweight TCP/HTTP reachability check against the
      // cluster endpoint.  If the endpoint is unreachable we return red.
      let reachable = false;
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const response = await fetch(cluster.endpoint, {
          method: "HEAD",
          signal: controller.signal,
        });
        clearTimeout(timeout);
        reachable = response.ok || response.status < 500;
      } catch {
        reachable = false;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          data: {
            cluster_id: id,
            reachable,
            status: reachable ? "green" : "red",
          },
        }),
      );
    } catch (err) {
      handleError(res, err);
    }
  })();
}

// ── Deploy Target Handlers ──────────────────────────────────────

/**
 * GET /gateway/deploy-targets
 *
 * Lists all deploy targets (workspace-to-cluster bindings).
 *
 * Query params:
 * - `workspace_id` — filter by workspace.
 * - `cluster_id` — filter by cluster.
 *
 * Response `200`:
 * ```json
 * { "data": [ { "id": "uuid", "workspace_id": "...", "cluster_id": "...", ... } ] }
 * ```
 */
export function listDeployTargetsHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  deps: GatewayDependencies,
  _params: Record<string, string>,
): void {
  (async () => {
    try {
      const query = getQueryParams(_req);
      const filter: { workspace_id?: string; cluster_id?: string } = {};
      const ws = query.get("workspace_id");
      if (ws) filter.workspace_id = ws;
      const cl = query.get("cluster_id");
      if (cl) filter.cluster_id = cl;
      const targets = await deps.store.listDeployTargets(
        Object.keys(filter).length > 0 ? filter : undefined,
      );
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: targets }));
    } catch (err) {
      handleError(res, err);
    }
  })();
}

/**
 * POST /gateway/deploy-targets
 *
 * Creates a new deploy target binding a workspace environment to a
 * specific cluster namespace.
 *
 * Request body:
 * ```json
 * {
 *   "workspace_id": "ws_abc123",
 *   "cluster_id": "cl_uuid",
 *   "environment": "prod",
 *   "namespace": "forge-myapp-prod",
 *   "labels": { "tier": "frontend" }
 * }
 * ```
 *
 * Required fields: `workspace_id`, `cluster_id`, `environment`.
 *
 * Response `201`:
 * ```json
 * { "data": { "id": "uuid", "workspace_id": "...", ... } }
 * ```
 */
export function createDeployTargetHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  body: unknown,
  deps: GatewayDependencies,
  _params: Record<string, string>,
): void {
  (async () => {
    try {
      const payload = body as Record<string, unknown>;
      if (!payload.workspace_id || !payload.cluster_id || !payload.environment) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: {
              code: "VALIDATION_ERROR",
              message: "Missing required fields: workspace_id, cluster_id, environment",
            },
          }),
        );
        return;
      }
      const target = await deps.store.createDeployTarget(payload);
      res.writeHead(201, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: target }));
    } catch (err) {
      handleError(res, err);
    }
  })();
}

/**
 * GET /gateway/deploy-targets/:id
 *
 * Retrieves a single deploy target by its unique ID.
 *
 * Response `200`:
 * ```json
 * { "data": { "id": "uuid", ... } }
 * ```
 */
export function getDeployTargetHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  deps: GatewayDependencies,
  params: Record<string, string>,
): void {
  (async () => {
    try {
      const id = params["id"];
      if (!id) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: { code: "VALIDATION_ERROR", message: "Missing deploy target ID in path" },
          }),
        );
        return;
      }
      const target = await deps.store.getDeployTarget(id);
      if (!target) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: { code: "NOT_FOUND", message: `Deploy target not found: ${id}` },
          }),
        );
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: target }));
    } catch (err) {
      handleError(res, err);
    }
  })();
}

/**
 * DELETE /gateway/deploy-targets/:id
 *
 * Permanently removes a deploy target binding.
 *
 * Response `200`:
 * ```json
 * { "data": { "id": "uuid" } }
 * ```
 */
export function deleteDeployTargetHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  deps: GatewayDependencies,
  params: Record<string, string>,
): void {
  (async () => {
    try {
      const id = params["id"];
      if (!id) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: { code: "VALIDATION_ERROR", message: "Missing deploy target ID in path" },
          }),
        );
        return;
      }
      await deps.store.deleteDeployTarget(id);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: { id } }));
    } catch (err) {
      handleError(res, err);
    }
  })();
}

/**
 * GET /gateway/namespace/stats
 *
 * Fetches namespace statistics from a remote cluster.
 *
 * Query params:
 * - `cluster_id` (required) — the cluster to query.
 * - `namespace` (required) — the namespace to inspect.
 *
 * Response `200`:
 * ```json
 * {
 *   "data": {
 *     "cluster_id": "uuid",
 *     "namespace": "forge-myapp-prod",
 *     "pods": { "total": 3, "running": 3, "pending": 0 },
 *     "services": 2,
 *     "deployments": 1,
 *     "pvc_count": 2,
 *     "events": [],
 *     "resource_usage": { "cpu": "750m", "memory": "1.2Gi" }
 *   }
 * }
 * ```
 */
export function getNamespaceStatsHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  deps: GatewayDependencies,
  _params: Record<string, string>,
): void {
  (async () => {
    try {
      const query = getQueryParams(_req);
      const clusterId = query.get("cluster_id");
      const namespace = query.get("namespace");

      if (!clusterId || !namespace) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: {
              code: "VALIDATION_ERROR",
              message: "Missing required query params: cluster_id, namespace",
            },
          }),
        );
        return;
      }

      // Verify the cluster exists
      const cluster = await deps.store.getCluster(clusterId);
      if (!cluster) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: { code: "NOT_FOUND", message: `Cluster not found: ${clusterId}` },
          }),
        );
        return;
      }

      // Attempt to reach the cluster and collect basic stats.
      // In a full implementation this would use the K8s API; for now we
      // return a placeholder response indicating the namespace exists.
      let reachable = false;
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const response = await fetch(cluster.endpoint, {
          method: "HEAD",
          signal: controller.signal,
        });
        clearTimeout(timeout);
        reachable = response.ok || response.status < 500;
      } catch {
        reachable = false;
      }

      if (!reachable) {
        res.writeHead(502, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: {
              code: "UPSTREAM_ERROR",
              message: `Cluster endpoint unreachable: ${cluster.endpoint}`,
            },
          }),
        );
        return;
      }

      // Placeholder namespace stats — a real implementation would query
      // the K8s API server for resource counts.
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          data: {
            cluster_id: clusterId,
            namespace,
            pods: { total: 0, running: 0, pending: 0 },
            services: 0,
            deployments: 0,
            pvc_count: 0,
            events: [],
            resource_usage: { cpu: "0m", memory: "0Mi" },
          },
        }),
      );
    } catch (err) {
      handleError(res, err);
    }
  })();
}
