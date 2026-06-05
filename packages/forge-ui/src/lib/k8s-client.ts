// ── K8s Client ──
// Kubernetes lifecycle abstraction for workspace management.
//
// Two modes:
//   K8s mode   – when KUBERNETES_SERVICE_HOST is set, uses the K8s API via fetch
//   Local mode – no K8s available; logs actions and returns mock values

import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";

// ── Metrics helpers ──

function parseCpuMetric(value: string): number {
  // value can be like "500m" (millicores), "1" (cores), "0.5", or "99740n" (nanocores)
  if (value.endsWith("n")) {
    // Nanocores to millicores: 1 millicore = 1,000,000 nanocores
    return Math.round(parseInt(value.slice(0, -1), 10) / 1000000) || 0;
  }
  if (value.endsWith("m")) {
    return parseInt(value.slice(0, -1), 10) || 0;
  }
  // Assume it's in cores, convert to millicores
  return Math.round(parseFloat(value) * 1000) || 0;
}

function parseMemoryMetric(value: string): number {
  // value can be like "128Mi", "1Gi", "512Ki", "1048576" (bytes)
  const match = value.match(/^(\d+(?:\.\d+)?)\s*(Ki|Mi|Gi|Ti|k|M|G|T|KiB|MiB|GiB)?$/i);
  if (!match) return parseInt(value, 10) || 0;
  const num = parseFloat(match[1]!);
  const unit = (match[2] ?? "").toLowerCase();
  const multipliers: Record<string, number> = {
    ki: 1024,
    mi: 1024 * 1024,
    gi: 1024 * 1024 * 1024,
    ti: 1024 * 1024 * 1024 * 1024,
    k: 1000,
    m: 1000 * 1000,
    g: 1000 * 1000 * 1000,
    t: 1000 * 1000 * 1000 * 1000,
  };
  const multiplier = multipliers[unit] ?? 1;
  return Math.round(num * multiplier);
}

function formatMemoryMetric(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)}Gi`;
  }
  if (bytes >= 1024 * 1024) {
    return `${Math.round(bytes / (1024 * 1024))}Mi`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)}Ki`;
  }
  return `${bytes}Ki`; // Always report at least Ki scale
}

export interface K8sClientConfig {
  /** K8s API base URL (auto-detected from env when running in-cluster) */
  apiServer?: string;
  /** Service account token (auto-loaded from /var/run/secrets when in-cluster) */
  token?: string;
  /** Namespace forge-ui itself runs in (default "forge-ui") */
  namespace?: string;
}

export interface DeployResult {
  podName: string;
  agentUrl: string;
  agentToken: string;
  ideUrl: string;
}

export interface DeploymentStatus {
  status: string;
  pods: number;
  ready: number;
}

export class K8sClient {
  private config: Required<K8sClientConfig>;
  private isLocal: boolean;

  constructor(config: K8sClientConfig = {}) {
    const inCluster = !!process.env.KUBERNETES_SERVICE_HOST;

    this.config = {
      apiServer:
        config.apiServer ??
        (inCluster
          ? `https://${process.env.KUBERNETES_SERVICE_HOST}:${process.env.KUBERNETES_SERVICE_PORT}`
          : ""),
      token: config.token ?? "",
      namespace: config.namespace ?? process.env.FORGE_UI_NAMESPACE ?? "forge-ui",
    };

    this.isLocal = !inCluster;

    // Auto-load in-cluster token from filesystem
    if (inCluster && !this.config.token) {
      try {
        this.config.token = execSync(
          "cat /var/run/secrets/kubernetes.io/serviceaccount/token",
          { encoding: "utf-8" },
        ).trim();
      } catch {
        console.warn("[forge-ui] Failed to read K8s service account token");
      }
    }
  }

  // ── Private K8s API helpers ──

  private async k8sFetch(path: string, method: string, body?: unknown): Promise<Response> {
    if (this.isLocal) {
      throw new Error("K8s API not available in local mode");
    }

    const url = `${this.config.apiServer}${path}`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };

    if (this.config.token) {
      headers["Authorization"] = `Bearer ${this.config.token}`;
    }

    if (method === "PATCH") {
      headers["Content-Type"] = "application/merge-patch+json";
    }

    const res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `K8s API error (${res.status} ${res.statusText})${text ? ": " + text.slice(0, 1000) : ""}`,
      );
    }

    return res;
  }

  private async k8sJson(path: string, method: string, body?: unknown): Promise<any> {
    const res = await this.k8sFetch(path, method, body);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  private async k8sText(path: string, method: string, body?: unknown): Promise<string> {
    const res = await this.k8sFetch(path, method, body);
    return res.text();
  }

  // ── Namespace operations ──

  /**
   * Create a K8s namespace for a workspace: forge-<slug>
   * Also applies ResourceQuota and NetworkPolicy.
   */
  async createWorkspaceNamespace(slug: string): Promise<{ namespace: string }> {
    const ns = `forge-${slug}`;

    if (this.isLocal) {
      console.log(`[forge-ui] LOCAL MODE: Would create namespace "${ns}" with quota + network policy`);
      return { namespace: ns };
    }

    // 1. Create namespace
    await this.k8sJson("/api/v1/namespaces", "POST", {
      apiVersion: "v1",
      kind: "Namespace",
      metadata: {
        name: ns,
        labels: {
          "app.kubernetes.io/managed-by": "forge-ui",
          "app.kubernetes.io/part-of": "secureai",
          "workspace": slug,
        },
      },
    });

    // 2. ResourceQuota (best-effort; non-fatal if it fails)
    try {
      await this.k8sJson(`/api/v1/namespaces/${ns}/resourcequotas`, "POST", {
        apiVersion: "v1",
        kind: "ResourceQuota",
        metadata: { name: "workspace-quota", namespace: ns },
        spec: {
          hard: {
            "limits.cpu": "2",
            "limits.memory": "4Gi",
            pods: "10",
          },
        },
      });
    } catch (err) {
      console.warn(`[forge-ui] ResourceQuota creation failed for ${ns}:`, err);
    }

    // 3. NetworkPolicy – deny ingress from other namespaces, allow from forge-ui
    try {
      await this.k8sJson(
        `/apis/networking.k8s.io/v1/namespaces/${ns}/networkpolicies`,
        "POST",
        {
          apiVersion: "networking.k8s.io/v1",
          kind: "NetworkPolicy",
          metadata: { name: "default-deny-ingress", namespace: ns },
          spec: {
            podSelector: {},
            policyTypes: ["Ingress"],
            ingress: [
              {
                from: [
                  {
                    namespaceSelector: {
                      matchLabels: {
                        "kubernetes.io/metadata.name": this.config.namespace,
                      },
                    },
                  },
                ],
              },
            ],
          },
        },
      );
    } catch (err) {
      console.warn(`[forge-ui] NetworkPolicy creation failed for ${ns}:`, err);
    }

    return { namespace: ns };
  }

  /**
   * Delete a workspace namespace.
   */
  async deleteWorkspaceNamespace(slug: string): Promise<void> {
    const ns = `forge-${slug}`;

    if (this.isLocal) {
      console.log(`[forge-ui] LOCAL MODE: Would delete namespace "${ns}"`);
      return;
    }

    try {
      await this.k8sJson(`/api/v1/namespaces/${ns}`, "DELETE");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      // Ignore 404 (already deleted)
      if (!msg.includes("404") && !msg.includes("Not Found")) {
        throw err;
      }
    }
  }

  // ── Agent deployment ──

  /**
   * Deploy the workspace-agent into the workspace namespace.
   * Creates PVC, Deployment, and ClusterIP Service.
   *
   * Returns the pod name, internal agent URL, and the generated agent token.
   */
  async deployWorkspaceAgent(
    namespace: string,
    slug: string,
    agentImageUrl?: string,
  ): Promise<DeployResult> {
    const image = agentImageUrl || process.env.WORKSPACE_AGENT_IMAGE || "forge/workspace-agent:latest";
    const deploymentName = `workspace-${slug}`;
    const serviceName = deploymentName;
    const pvcName = `workspace-data-${slug}`;
    const agentToken = randomUUID();

    if (this.isLocal) {
      console.log(`[forge-ui] LOCAL MODE: Would deploy workspace agent`);
      console.log(`  Namespace:   ${namespace}`);
      console.log(`  Deployment:  ${deploymentName}`);
      console.log(`  Image:       ${image}`);
      console.log(`  Agent Token: ${agentToken}`);
      return {
        podName: `${deploymentName}-local`,
        agentUrl: `http://localhost:8090`,
        agentToken,
        ideUrl: `http://localhost:8080`,
      };
    }

    // 1. PersistentVolumeClaim
    try {
      await this.k8sJson(`/api/v1/namespaces/${namespace}/persistentvolumeclaims`, "POST", {
        apiVersion: "v1",
        kind: "PersistentVolumeClaim",
        metadata: { name: pvcName, namespace },
        spec: {
          accessModes: ["ReadWriteOnce"],
          resources: { requests: { storage: "10Gi" } },
        },
      });
    } catch (err) {
      console.warn(`[forge-ui] PVC creation failed for ${pvcName}:`, err);
    }

    // 2. Deployment
    await this.k8sJson(`/apis/apps/v1/namespaces/${namespace}/deployments`, "POST", {
      apiVersion: "apps/v1",
      kind: "Deployment",
      metadata: {
        name: deploymentName,
        namespace,
        labels: { app: "workspace-agent", workspace: slug },
      },
      spec: {
        replicas: 1,
        selector: {
          matchLabels: { app: "workspace-agent", workspace: slug },
        },
        template: {
          metadata: {
            labels: { app: "workspace-agent", workspace: slug },
          },
          spec: {
            containers: [
              {
                name: "workspace-agent",
                image,
                imagePullPolicy: "IfNotPresent",
                ports: [
                  { containerPort: 8090, name: "agent-http" },
                  { containerPort: 8080, name: "ide-http" },
                ],
                env: [
                  { name: "FORGE_AGENT_TOKEN", value: agentToken },
                  { name: "WORKSPACE_PATH", value: "/workspace" },
                ],
                resources: {
                  limits: { cpu: "1", memory: "2Gi" },
                  requests: { cpu: "250m", memory: "512Mi" },
                },
                volumeMounts: [{ name: "workspace-data", mountPath: "/workspace" }],
              },
            ],
            volumes: [
              {
                name: "workspace-data",
                persistentVolumeClaim: { claimName: pvcName },
              },
            ],
          },
        },
      },
    });

    // 3. ClusterIP Service (workspace-agent on 8090, code-server on 8080)
    await this.k8sJson(`/api/v1/namespaces/${namespace}/services`, "POST", {
      apiVersion: "v1",
      kind: "Service",
      metadata: {
        name: serviceName,
        namespace,
        labels: { app: "workspace-agent", workspace: slug },
      },
      spec: {
        selector: { app: "workspace-agent", workspace: slug },
        ports: [
          { port: 8090, targetPort: 8090, name: "agent-http" },
          { port: 8080, targetPort: 8080, name: "ide-http" },
        ],
      },
    });

    const agentUrl = `http://${serviceName}.${namespace}.svc.cluster.local:8090`;
    const ideUrl = `http://${serviceName}.${namespace}.svc.cluster.local:8080`;

    return {
      podName: deploymentName,
      agentUrl,
      agentToken,
      ideUrl,
    };
  }

  // ── Scaling ──

  /**
   * Scale a workspace deployment to the given number of replicas.
   * 0 = stop, 1 = start.
   */
  async scaleDeployment(namespace: string, deploymentName: string, replicas: number): Promise<void> {
    if (this.isLocal) {
      console.log(`[forge-ui] LOCAL MODE: Would scale ${deploymentName} to ${replicas} replicas`);
      return;
    }

    await this.k8sJson(
      `/apis/apps/v1/namespaces/${namespace}/deployments/${deploymentName}`,
      "PATCH",
      {
        spec: { replicas },
      },
    );
  }

  // ── Status ──

  /**
   * Get deployment status.
   */
  async getDeploymentStatus(namespace: string, deploymentName: string): Promise<DeploymentStatus> {
    if (this.isLocal) {
      return { status: "Running", pods: 1, ready: 1 };
    }

    const result = await this.k8sJson(
      `/apis/apps/v1/namespaces/${namespace}/deployments/${deploymentName}`,
      "GET",
    );

    const s = result?.status ?? {};
    return {
      status: s.conditions?.[0]?.type ?? s.replicas > 0 ? "Running" : "Stopped",
      pods: s.replicas ?? 0,
      ready: s.readyReplicas ?? 0,
    };
  }

  /**
   * Get pod status — for checking if a specific pod is running.
   */
  async getPodStatus(namespace: string, podName: string): Promise<"running" | "stopped" | "error"> {
    if (this.isLocal) {
      return "running";
    }

    try {
      // podName might be a deployment name — try to find the actual pod by label
      let targetPod = podName;
      try {
        const podList = await this.k8sJson(
          `/api/v1/namespaces/${namespace}/pods?labelSelector=app=workspace-agent,workspace=${podName.replace("workspace-", "")}`,
          "GET",
        );
        const pods = podList?.items ?? [];
        if (pods.length > 0) {
          targetPod = pods[0].metadata?.name ?? podName;
        }
      } catch {
        // Fallback to using podName directly
      }

      const result = await this.k8sJson(
        `/api/v1/namespaces/${namespace}/pods/${targetPod}`,
        "GET",
      );

      const phase = result?.status?.phase;
      if (phase === "Running") return "running";
      if (phase === "Failed") return "error";
      return "stopped";
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("404") || msg.includes("Not Found")) {
        return "stopped";
      }
      return "error";
    }
  }

  // ── Restart ──

  /**
   * Restart a deployment by doing a rollout restart (patch with a timestamp annotation).
   */
  async restartDeployment(namespace: string, deploymentName: string): Promise<void> {
    if (this.isLocal) {
      console.log(`[forge-ui] LOCAL MODE: Would restart deployment ${deploymentName}`);
      return;
    }

    await this.k8sJson(
      `/apis/apps/v1/namespaces/${namespace}/deployments/${deploymentName}`,
      "PATCH",
      {
        spec: {
          template: {
            metadata: {
              annotations: {
                "kubectl.kubernetes.io/restartedAt": new Date().toISOString(),
              },
            },
          },
        },
      },
    );
  }

  // ── Pod logs ──

  /**
   * Get logs from a specific pod and container.
   */
  async getPodLogs(
    namespace: string,
    podName: string,
    container?: string,
    tail?: number,
  ): Promise<string[]> {
    if (this.isLocal) {
      return ["[forge-ui] LOCAL MODE: No logs available"];
    }

    const params = new URLSearchParams();
    if (container) params.set("container", container);
    if (tail != null) params.set("tailLines", String(tail));
    const queryString = params.toString() ? `?${params.toString()}` : "";

    const raw = await this.k8sText(
      `/api/v1/namespaces/${namespace}/pods/${podName}/log${queryString}`,
      "GET",
    );

    return raw ? raw.split("\n").filter((l: string) => l.length > 0) : [];
  }

  // ── Pod metrics ──

  /**
   * Get resource usage metrics for a pod from metrics.k8s.io.
   * If the metrics API is not available, returns null.
   */
  async getPodMetrics(
    namespace: string,
    podName: string,
  ): Promise<{ cpu: string; memory: string } | null> {
    if (this.isLocal) {
      return null;
    }

    podName = await this.resolvePodName(namespace, podName);
    try {
      const result = await this.k8sJson(
        `/apis/metrics.k8s.io/v1beta1/namespaces/${namespace}/pods/${podName}`,
        "GET",
      );

      const containers = result?.containers ?? [];
      if (containers.length === 0) return null;

      // Sum CPU and memory across all containers
      let totalCpu = 0;
      let totalMemory = 0;

      for (const c of containers) {
        const cpuStr = c.usage?.cpu ?? "0";
        const memStr = c.usage?.memory ?? "0";
        totalCpu += parseCpuMetric(cpuStr);
        totalMemory += parseMemoryMetric(memStr);
      }

      return {
        cpu: `${totalCpu}m`,
        memory: formatMemoryMetric(totalMemory),
      };
    } catch {
      // Metrics API not available
      return null;
    }
  }

  // ── Convenience methods for workspace lifecycle ──

  /**
   * Start a workspace agent deployment (scale to 1 replica).
   */
  async startWorkspaceAgent(namespace: string): Promise<void> {
    const deploymentName = namespace.replace("forge-", "workspace-");
    await this.scaleDeployment(namespace, deploymentName, 1);
  }

  /**
   * Stop a workspace agent deployment (scale to 0 replicas).
   */
  async stopWorkspaceAgent(namespace: string): Promise<void> {
    const deploymentName = namespace.replace("forge-", "workspace-");
    await this.scaleDeployment(namespace, deploymentName, 0);
  }

  // ── Pod name resolution ──

  /**
   * Resolve a deployment name (e.g. "workspace-kyle-test") to the actual pod name
   * (e.g. "workspace-kyle-test-975548f5-fpscw") via label selector lookup.
   * Falls back to the original name if no matching pod is found.
   */
  private async resolvePodName(namespace: string, podName: string): Promise<string> {
    if (this.isLocal) return podName;

    try {
      const podList = await this.k8sJson(
        `/api/v1/namespaces/${namespace}/pods?labelSelector=app=workspace-agent,workspace=${podName.replace("workspace-", "")}`,
        "GET",
      );
      const pods = podList?.items ?? [];
      if (pods.length > 0) {
        return pods[0].metadata?.name ?? podName;
      }
    } catch {
      // Fallback to using podName directly
    }
    return podName;
  }

  // ── Exec ──

  /**
   * Execute a command in a workspace container pod.
   * Uses the Kubernetes exec API via SPDY/websocket.
   */
  async execCommand(
    namespace: string,
    podName: string,
    command: string,
    container?: string,
  ): Promise<string> {
    if (this.isLocal) {
      console.log(`[forge-ui] LOCAL MODE: Would exec "${command}" in ${namespace}/${podName}`);
      return "local-mode-no-output";
    }

    podName = await this.resolvePodName(namespace, podName);
    const containerParam = container ? `&container=${container}` : "";
    const commandEncoded = encodeURIComponent(command);
    const path = `/api/v1/namespaces/${namespace}/pods/${podName}/exec?command=${commandEncoded}&stdout=true&stderr=true${containerParam}`;

    try {
      const result = await this.k8sText(path, "POST");
      return result;
    } catch (err) {
      // Fallback: try using the agent URL to execute via the workspace bridge
      console.warn(`[forge-ui] K8s exec failed, command may not have executed: ${command}`);
      throw err;
    }
  }

  // ── Pod info ──

  /**
   * Get detailed pod info: restart count and creation timestamp.
   */
  async getPodInfo(
    namespace: string,
    podName: string,
  ): Promise<{ restarts: number; creationTimestamp: string } | null> {
    if (this.isLocal) {
      return { restarts: 0, creationTimestamp: new Date().toISOString() };
    }

    podName = await this.resolvePodName(namespace, podName);
    try {
      const result = await this.k8sJson(
        `/api/v1/namespaces/${namespace}/pods/${podName}`,
        "GET",
      );

      const containerStatuses = result?.status?.containerStatuses ?? [];
      const restarts = containerStatuses.reduce(
        (sum: number, cs: { restartCount?: number }) => sum + (cs.restartCount ?? 0),
        0,
      );
      const creationTimestamp = result?.metadata?.creationTimestamp ?? new Date().toISOString();

      return { restarts, creationTimestamp };
    } catch {
      return null;
    }
  }

  // ── Logs ──

  /**
   * Get logs from the first workspace pod in the namespace.
   * If no podName is given, auto-discovers the first pod with label app=workspace-agent.
   */
  async getWorkspacePodLogs(namespace: string, podName?: string, tail?: number): Promise<string[]> {
    if (this.isLocal) {
      return ["[forge-ui] LOCAL MODE: No logs available"];
    }

    if (!podName) {
      const pods = await this.k8sJson(
        `/api/v1/namespaces/${namespace}/pods?labelSelector=app%3Dworkspace-agent`,
        "GET",
      );

      const items = pods?.items ?? [];
      if (items.length === 0) return ["No workspace pods found in namespace"];

      // Pick the first running pod, or the first pod overall
      const running = items.find(
        (p: any) => p.status?.phase === "Running",
      );
      podName = (running ?? items[0])?.metadata?.name;
      if (!podName) return ["No pod name available"];
    }

    const tailParam = tail != null ? `?tailLines=${tail}` : "";
    const raw = await this.k8sText(
      `/api/v1/namespaces/${namespace}/pods/${podName}/log${tailParam}`,
      "GET",
    );

    return raw ? raw.split("\n").filter((l: string) => l.length > 0) : [];
  }
}

// ── Singleton ──

let k8sClient: K8sClient | null = null;

/**
 * Get the singleton K8sClient.
 * Auto-detects in-cluster vs local mode from environment variables.
 */
export function getK8sClient(): K8sClient {
  if (!k8sClient) {
    k8sClient = new K8sClient({
      namespace: process.env.FORGE_UI_NAMESPACE ?? "forge-ui",
    });
  }
  return k8sClient;
}
