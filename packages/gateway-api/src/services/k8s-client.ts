import * as k8s from "@kubernetes/client-node";

// ── CRD type interfaces ─────────────────────────────────────────

export interface ForgeDeployment {
  apiVersion: string;
  kind: string;
  metadata: k8s.V1ObjectMeta;
  spec: {
    appName: string;
    image: string;
    tag: string;
    environment: string;
    namespace: string;
    replicas: number;
    resources?: Record<string, unknown>;
    claims?: Record<string, unknown>;
  };
  status?: {
    deploymentID: string;
    phase: string;
    url: string;
    healthy: boolean;
    error?: string;
  };
}

const GROUP = "forge.secureai-forge.io";
const VERSION = "v1";

/**
 * Real Kubernetes API client for interacting with Forge CRDs.
 *
 * When a real cluster is not available (dev mode), factory functions
 * return `null` so callers can fall back to in-memory stores.
 */
export class K8sClient {
  private customApi: k8s.CustomObjectsApi;
  private kc: k8s.KubeConfig;
  /** The default namespace, derived from `KUBERNETES_NAMESPACE` env or "default". */
  public readonly namespace: string;

  constructor() {
    this.kc = new k8s.KubeConfig();
    this.kc.loadFromDefault();
    this.customApi = this.kc.makeApiClient(k8s.CustomObjectsApi);
    this.namespace = process.env.KUBERNETES_NAMESPACE || "default";
  }

  // ── ForgeDeployment CRD operations ───────────────────────────

  async createForgeDeployment(
    deployment: Omit<ForgeDeployment, "status">,
  ): Promise<ForgeDeployment> {
    const result = await this.customApi.createNamespacedCustomObject({
      group: GROUP,
      version: VERSION,
      namespace: deployment.spec.namespace,
      plural: "forgedeployments",
      body: deployment as unknown as object,
    });
    return result.body as ForgeDeployment;
  }

  async getForgeDeployment(
    namespace: string,
    name: string,
  ): Promise<ForgeDeployment | null> {
    try {
      const result = await this.customApi.getNamespacedCustomObject({
        group: GROUP,
        version: VERSION,
        namespace,
        plural: "forgedeployments",
        name,
      });
      return result.body as ForgeDeployment;
    } catch (e: unknown) {
      if (isK8sNotFound(e)) return null;
      throw e;
    }
  }

  // ── AccessRequest CRD operations ─────────────────────────────

  async createAccessRequestCR(
    namespace: string,
    request: Record<string, unknown>,
  ): Promise<unknown> {
    return this.customApi.createNamespacedCustomObject({
      group: GROUP,
      version: VERSION,
      namespace,
      plural: "accessrequests",
      body: request,
    });
  }

  /**
   * Patch the status sub-resource of an AccessRequest CR.
   * Used by the AccessManager when approving/denying requests.
   */
  async patchAccessRequestStatus(
    namespace: string,
    name: string,
    status: Record<string, unknown>,
  ): Promise<unknown> {
    return this.customApi.patchNamespacedCustomObjectStatus({
      group: GROUP,
      version: VERSION,
      namespace,
      plural: "accessrequests",
      name,
      body: status,
    });
  }

  // ── Health check ─────────────────────────────────────────────

  /** Returns `true` if the K8s API is reachable. */
  async ping(): Promise<boolean> {
    try {
      const coreApi = this.kc.makeApiClient(k8s.CoreV1Api);
      await coreApi.listNamespace({ limit: 1 });
      return true;
    } catch {
      return false;
    }
  }
}

// ── Helpers ─────────────────────────────────────────────────────

function isK8sNotFound(e: unknown): boolean {
  if (e && typeof e === "object" && "response" in e) {
    const resp = (e as { response: { statusCode?: number } }).response;
    return resp?.statusCode === 404;
  }
  return false;
}

/**
 * Attempt to create a {@link K8sClient}.  Returns `null` when no
 * Kubernetes cluster is available (e.g. local dev without a cluster),
 * which callers can use to fall back to in-memory stores.
 */
export function tryCreateK8sClient(): K8sClient | null {
  try {
    const client = new K8sClient();
    return client;
  } catch {
    return null;
  }
}
