import type {
  DeployRequest,
  DeployResponse,
  StatusResponse,
  PermissionsResponse,
  ABACCheckRequest,
  ABACCheckResponse,
  AccessRequest,
  PromotionRequest,
  ComplianceStatus,
} from "@forge/shared";

/**
 * Metrics data returned from the gateway API.
 */
export interface MetricsResponse {
  appName: string;
  environment: string;
  requestsTotal?: number;
  requestsPerSecond?: number;
  latencyP99?: number;
  errorRate?: number;
  uptime?: number;
  status?: string;
  [key: string]: unknown;
}

/**
 * Default base URL for the Forge Gateway API.
 * Override via the `FORGE_GATEWAY_URL` environment variable.
 */
const DEFAULT_BASE_URL =
  "http://gateway-api.shared-services.svc.cluster.local:8080";

/**
 * HTTP client for the Forge Gateway API.
 *
 * Uses native `fetch` (available in Node.js 22+).
 * Authentication is handled via the stored Bearer token from `forge login`.
 */
export class GatewayClient {
  private readonly baseUrl: string;

  constructor(baseUrl?: string) {
    this.baseUrl = (baseUrl ?? process.env.FORGE_GATEWAY_URL ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Returns stored auth token from the auth service.
   * Import is lazy to avoid circular dependencies at module level.
   */
  private async getAuthHeaders(): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    try {
      const { getToken } = await import("./auth.js");
      const token = getToken();
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }
    } catch {
      // Auth module not available; proceed without token
    }
    return headers;
  }

  /**
   * Performs an HTTP request against the gateway API.
   *
   * @param method  - HTTP method.
   * @param path    - URL path (e.g. `/gateway/deploy`).
   * @param body    - Optional request body (serialized to JSON).
   * @returns Parsed JSON response.
   */
  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const headers = await this.getAuthHeaders();
    const options: RequestInit = { method, headers };

    if (body !== undefined) {
      options.body = JSON.stringify(body);
    }

    const response = await fetch(url, options);

    if (!response.ok) {
      const errorText = await response.text().catch(() => "Unknown error");
      throw new Error(
        `Gateway API error (${response.status}): ${errorText}`,
      );
    }

    // Handle 204 No Content
    if (response.status === 204) {
      return undefined as T;
    }

    return response.json() as Promise<T>;
  }

  // ---------------------------------------------------------------------------
  // Public API methods
  // ---------------------------------------------------------------------------

  /**
   * Initiates an application deployment.
   *
   * @param req - Deployment request payload.
   * @returns The deployment response with a tracking ID.
   */
  async deploy(req: DeployRequest): Promise<DeployResponse> {
    return this.request<DeployResponse>("POST", "/gateway/deploy", req);
  }

  /**
   * Polls the status of a deployment.
   *
   * @param deploymentId - The deployment tracking ID.
   * @returns Current deployment status.
   */
  async getStatus(deploymentId: string): Promise<StatusResponse> {
    return this.request<StatusResponse>(
      "GET",
      `/gateway/status/${encodeURIComponent(deploymentId)}`,
    );
  }

  /**
   * Retrieves the current user's permissions.
   *
   * @returns Permissions and role information.
   */
  async getPermissions(): Promise<PermissionsResponse> {
    return this.request<PermissionsResponse>("GET", "/gateway/permissions");
  }

  /**
   * Performs an ABAC (Attribute-Based Access Control) policy check.
   *
   * @param req - The access check request.
   * @returns Whether the action is allowed and why.
   */
  async abacCheck(req: ABACCheckRequest): Promise<ABACCheckResponse> {
    return this.request<ABACCheckResponse>(
      "POST",
      "/gateway/abac-check",
      req,
    );
  }

  /**
   * Returns the list of available AI models, grouped by provider.
   *
   * @returns Record of provider name to model ID list.
   */
  async getModels(): Promise<Record<string, string[]>> {
    return this.request<Record<string, string[]>>("GET", "/gateway/models");
  }

  /**
   * Requests temporary elevated access to a namespace.
   *
   * @param namespace - Target namespace.
   * @param duration  - Duration string (e.g. "4h", "1d").
   * @param reason    - Justification for access.
   * @returns The created access request.
   */
  async requestAccess(
    namespace: string,
    duration: string,
    reason: string,
  ): Promise<AccessRequest> {
    return this.request<AccessRequest>("POST", "/gateway/access/request", {
      namespace,
      duration,
      reason,
    });
  }

  /**
   * Lists access requests, optionally filtered to pending only.
   *
   * @param pending - If true, only return pending requests.
   * @returns Array of access requests.
   */
  async listAccessRequests(pending?: boolean): Promise<AccessRequest[]> {
    const query = pending ? "?pending=true" : "";
    return this.request<AccessRequest[]>(
      "GET",
      `/gateway/access${query}`,
    );
  }

  /**
   * Approves a pending access request.
   *
   * @param id - The access request ID.
   * @returns The updated access request.
   */
  async approveAccessRequest(id: string): Promise<AccessRequest> {
    return this.request<AccessRequest>(
      "POST",
      `/gateway/access/${encodeURIComponent(id)}/approve`,
    );
  }

  /**
   * Triggers a promotion pipeline from one environment to another.
   *
   * @param req - Promotion request details.
   * @returns The deployment response from the target environment.
   */
  async triggerPromotion(req: PromotionRequest): Promise<DeployResponse> {
    return this.request<DeployResponse>(
      "POST",
      "/gateway/promote",
      req,
    );
  }

  /**
   * Retrieves the current compliance status for an application.
   *
   * @param app - Application name.
   * @returns Compliance status with control counts.
   */
  async getComplianceStatus(app: string): Promise<ComplianceStatus> {
    return this.request<ComplianceStatus>(
      "GET",
      `/gateway/compliance/${encodeURIComponent(app)}`,
    );
  }

  /**
   * Triggers the generation of a System Security Plan (SSP) document.
   *
   * @param app    - Application name.
   * @param impact - Impact level (low | moderate | high).
   * @returns Object containing the output path of the generated SSP.
   */
  async generateSsp(
    app: string,
    impact: string,
  ): Promise<{ path: string }> {
    return this.request<{ path: string }>(
      "POST",
      "/gateway/ssp/generate",
      { app, impact },
    );
  }

  /**
   * Submits a library approval request to the Gateway API.
   *
   * @param packageName - The package name to request approval for.
   * @param version     - The package version (or "latest").
   * @param reason      - Justification for the library.
   * @returns The created approval request record.
   */
  async requestLibraryApproval(
    packageName: string,
    version: string,
    reason: string,
  ): Promise<{ id: string; packageName: string; status: string; requestedAt: string }> {
    return this.request<{ id: string; packageName: string; status: string; requestedAt: string }>(
      "POST",
      "/gateway/libraries/request-approval",
      { packageName, version, reason },
    );
  }

  /**
   * Triggers rotation of a named secret.
   *
   * @param name - The secret name to rotate.
   * @returns Object indicating success.
   */
  async rotateSecret(
    name: string,
  ): Promise<{ success: boolean; message?: string }> {
    return this.request<{ success: boolean; message?: string }>(
      "POST",
      `/gateway/secrets/${encodeURIComponent(name)}/rotate`,
    );
  }

  /**
   * Retrieves application metrics from Prometheus via the Gateway API.
   *
   * @param appName - The application name.
   * @returns Metrics data for the application.
   */
  async getMetrics(appName: string): Promise<MetricsResponse> {
    return this.request<MetricsResponse>(
      "GET",
      `/gateway/metrics/${encodeURIComponent(appName)}`,
    );
  }
}

/** Singleton gateway client instance. */
let defaultClient: GatewayClient | null = null;

/**
 * Returns the default {@link GatewayClient} instance, creating it if needed.
 *
 * @returns The shared GatewayClient.
 */
export function getGatewayClient(): GatewayClient {
  if (!defaultClient) {
    defaultClient = new GatewayClient();
  }
  return defaultClient;
}
