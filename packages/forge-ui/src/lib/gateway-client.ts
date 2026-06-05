// Client for the platform's gateway-api service
// In cluster: http://gateway-api.shared-services:8080/gateway/
// In dev: http://localhost:8082/gateway/

const GATEWAY_API_URL =
  process.env.GATEWAY_API_URL ?? "http://localhost:8082/gateway";

export interface DeployResponse {
  id: string;
  status: string;
  message: string;
}

export interface PromotionRequest {
  app_name: string;
  from_environment: string;
  to_environment: string;
  image_tag: string;
}

export interface ComplianceStatus {
  total: number;
  implemented: number;
  partial: number;
  planned: number;
  not_implemented: number;
  compliance_percentage: number;
}

export interface ComplianceControl {
  id: string;
  family: string;
  title: string;
  status: string;
  description: string;
}

async function gatewayFetch<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(`${GATEWAY_API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`gateway-api error ${response.status}: ${text}`);
  }

  return response.json() as Promise<T>;
}

export const gatewayClient = {
  // Deployments
  deploy: (body: {
    app_name: string;
    environment: string;
    image: string;
  }) =>
    gatewayFetch<DeployResponse>("/deploy", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  getStatus: (id: string) =>
    gatewayFetch<{ id: string; status: string }>(`/status/${id}`),

  // Pipeline promotion
  promote: (body: PromotionRequest) =>
    gatewayFetch<DeployResponse>("/promote", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // Compliance
  getCompliance: (app: string) =>
    gatewayFetch<ComplianceStatus>(`/compliance/${app}`),

  getComplianceControls: () =>
    gatewayFetch<ComplianceControl[]>("/compliance/controls"),

  getComplianceDrift: () =>
    gatewayFetch<Array<{ control_id: string; expected: string; actual: string }>>(
      "/compliance/drift",
    ),

  runComplianceChecks: (app: string) =>
    gatewayFetch<{ results: unknown[] }>("/compliance/run-checks", {
      method: "POST",
      body: JSON.stringify({ app_name: app }),
    }),

  // Audit
  getAuditLogs: (params?: { app?: string; limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.app) query.set("app", params.app);
    if (params?.limit) query.set("limit", String(params.limit));
    const qs = query.toString();
    return gatewayFetch<Array<Record<string, unknown>>>(
      `/audit/logs${qs ? `?${qs}` : ""}`,
    );
  },

  // Models
  getModels: () =>
    gatewayFetch<Array<{ name: string; provider: string }>>("/models"),
};
