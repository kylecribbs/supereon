import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type {
  DeployRequest,
  DeployResponse,
  StatusResponse,
  PermissionsResponse,
  ABACCheckResponse,
  AccessRequest,
  PromotionRequest,
  ComplianceStatus,
} from "@forge/shared";
import type { MetricsResponse } from "./gateway-client.js";

// Mock auth module so getGatewayClient doesn't try to import it dynamically
vi.mock("./auth.js", () => ({
  getToken: vi.fn(),
}));

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

import { GatewayClient, getGatewayClient } from "./gateway-client.js";

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  // Reset the singleton
  vi.stubGlobal("fetch", mockFetch);
});

describe("GatewayClient", () => {
  const client = new GatewayClient("http://localhost:8080");

  function mockResponse(data: unknown, status = 200, statusText = "OK") {
    return {
      ok: status >= 200 && status < 300,
      status,
      statusText,
      json: () => Promise.resolve(data),
      text: () => Promise.resolve(typeof data === "string" ? data : JSON.stringify(data)),
    };
  }

  describe("constructor", () => {
    it("should use provided base URL", async () => {
      const c = new GatewayClient("http://custom:9999");
      mockFetch.mockResolvedValue(mockResponse({}));
      await c.getPermissions();
      expect(mockFetch.mock.calls[0][0]).toBe("http://custom:9999/gateway/permissions");
    });

    it("should use FORGE_GATEWAY_URL env when no URL provided", async () => {
      const orig = process.env.FORGE_GATEWAY_URL;
      process.env.FORGE_GATEWAY_URL = "http://env-url:3000";
      const c = new GatewayClient();
      mockFetch.mockResolvedValue(mockResponse({}));
      await c.getPermissions();
      expect(mockFetch.mock.calls[0][0]).toBe("http://env-url:3000/gateway/permissions");
      process.env.FORGE_GATEWAY_URL = orig;
    });

    it("should trim trailing slashes from base URL", async () => {
      const c = new GatewayClient("http://test/");
      mockFetch.mockResolvedValue(mockResponse({}));
      await c.getPermissions();
      expect(mockFetch.mock.calls[0][0]).toBe("http://test/gateway/permissions");
    });
  });

  describe("deploy", () => {
    it("should POST to /gateway/deploy with correct body", async () => {
      const req: DeployRequest = { app: "my-app", image: "my-app:1.0.0", environment: "dev" };
      const resp: DeployResponse = { deploymentId: "dep-123", status: "pending" };
      mockFetch.mockResolvedValue(mockResponse(resp));

      const result = await client.deploy(req);
      expect(result).toEqual(resp);
      expect(mockFetch).toHaveBeenCalledWith(
        "http://localhost:8080/gateway/deploy",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify(req),
        }),
      );
    });
  });

  describe("getStatus", () => {
    it("should GET /gateway/status/:id", async () => {
      const resp: StatusResponse = { status: "running", healthy: true, replicas: 3, updatedAt: "2024-01-01" };
      mockFetch.mockResolvedValue(mockResponse(resp));

      const result = await client.getStatus("dep-123");
      expect(result).toEqual(resp);
      expect(mockFetch).toHaveBeenCalledWith(
        "http://localhost:8080/gateway/status/dep-123",
        expect.objectContaining({ method: "GET" }),
      );
    });

    it("should encode the deployment ID", async () => {
      mockFetch.mockResolvedValue(mockResponse({ status: "pending", healthy: true, replicas: 1, updatedAt: "" }));
      await client.getStatus("dep/123");
      expect(mockFetch.mock.calls[0][0]).toContain("/gateway/status/dep%2F123");
    });
  });

  describe("getPermissions", () => {
    it("should GET /gateway/permissions", async () => {
      const resp: PermissionsResponse = { roles: ["developer"], clearance: "internal", projects: ["app"], canDeployTo: ["dev"], canAccess: ["app"] };
      mockFetch.mockResolvedValue(mockResponse(resp));

      const result = await client.getPermissions();
      expect(result).toEqual(resp);
      expect(mockFetch).toHaveBeenCalledWith(
        "http://localhost:8080/gateway/permissions",
        expect.objectContaining({ method: "GET" }),
      );
    });
  });

  describe("abacCheck", () => {
    it("should POST to /gateway/abac-check", async () => {
      const resp: ABACCheckResponse = { allowed: true };
      mockFetch.mockResolvedValue(mockResponse(resp));

      const result = await client.abacCheck({ action: "deploy:production", resource: "app:my-app", attributes: {} });
      expect(result).toEqual(resp);
      expect(mockFetch).toHaveBeenCalledWith(
        "http://localhost:8080/gateway/abac-check",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ action: "deploy:production", resource: "app:my-app", attributes: {} }),
        }),
      );
    });
  });

  describe("getModels", () => {
    it("should GET /gateway/models", async () => {
      mockFetch.mockResolvedValue(mockResponse({ openai: ["gpt-4"], anthropic: ["claude-3"] }));
      const result = await client.getModels();
      expect(result).toEqual({ openai: ["gpt-4"], anthropic: ["claude-3"] });
      expect(mockFetch).toHaveBeenCalledWith(
        "http://localhost:8080/gateway/models",
        expect.objectContaining({ method: "GET" }),
      );
    });
  });

  describe("requestAccess", () => {
    it("should POST to /gateway/access/request with namespace, duration, reason", async () => {
      const resp: AccessRequest = { id: "ar-1", userId: "u1", namespace: "prod", duration: "4h", reason: "incident", status: "pending", requestedAt: "2024-01-01T00:00:00Z" };
      mockFetch.mockResolvedValue(mockResponse(resp));

      const result = await client.requestAccess("prod", "4h", "incident response");
      expect(result).toEqual(resp);
      expect(mockFetch).toHaveBeenCalledWith(
        "http://localhost:8080/gateway/access/request",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ namespace: "prod", duration: "4h", reason: "incident response" }),
        }),
      );
    });
  });

  describe("listAccessRequests", () => {
    it("should GET /gateway/access", async () => {
      mockFetch.mockResolvedValue(mockResponse([]));
      await client.listAccessRequests();
      expect(mockFetch).toHaveBeenCalledWith(
        "http://localhost:8080/gateway/access",
        expect.objectContaining({ method: "GET" }),
      );
    });

    it("should add ?pending=true query parameter", async () => {
      mockFetch.mockResolvedValue(mockResponse([]));
      await client.listAccessRequests(true);
      expect(mockFetch.mock.calls[0][0]).toBe("http://localhost:8080/gateway/access?pending=true");
    });
  });

  describe("approveAccessRequest", () => {
    it("should POST to /gateway/access/:id/approve", async () => {
      const resp: AccessRequest = { id: "ar-1", userId: "u1", namespace: "prod", duration: "4h", reason: "test", status: "approved", requestedAt: "", approvedBy: "admin" };
      mockFetch.mockResolvedValue(mockResponse(resp));
      const result = await client.approveAccessRequest("ar-1");
      expect(result).toEqual(resp);
      expect(mockFetch).toHaveBeenCalledWith(
        "http://localhost:8080/gateway/access/ar-1/approve",
        expect.objectContaining({ method: "POST" }),
      );
    });

    it("should encode the request ID", async () => {
      mockFetch.mockResolvedValue(mockResponse({ id: "", userId: "", namespace: "", duration: "", reason: "", status: "pending", requestedAt: "" }));
      await client.approveAccessRequest("ar/1");
      expect(mockFetch.mock.calls[0][0]).toContain("/gateway/access/ar%2F1/approve");
    });
  });

  describe("triggerPromotion", () => {
    it("should POST to /gateway/promote with the promotion request", async () => {
      const req: PromotionRequest = { appName: "my-app", from: "dev", to: "staging", commit: "abc123", requestedBy: "user@test.com", mfaVerified: true };
      const resp: DeployResponse = { deploymentId: "promo-1", status: "pending" };
      mockFetch.mockResolvedValue(mockResponse(resp));

      const result = await client.triggerPromotion(req);
      expect(result).toEqual(resp);
      expect(mockFetch).toHaveBeenCalledWith(
        "http://localhost:8080/gateway/promote",
        expect.objectContaining({ method: "POST", body: JSON.stringify(req) }),
      );
    });
  });

  describe("getComplianceStatus", () => {
    it("should GET /gateway/compliance/:app", async () => {
      const resp: ComplianceStatus = { appName: "my-app", environment: "dev", impact: "low", totalControls: 100, implemented: 50, partial: 30, planned: 15, notApplicable: 5, driftDetected: false };
      mockFetch.mockResolvedValue(mockResponse(resp));

      const result = await client.getComplianceStatus("my-app");
      expect(result).toEqual(resp);
      expect(mockFetch).toHaveBeenCalledWith(
        "http://localhost:8080/gateway/compliance/my-app",
        expect.objectContaining({ method: "GET" }),
      );
    });

    it("should encode the app name", async () => {
      mockFetch.mockResolvedValue(mockResponse({ appName: "my app", environment: "dev", impact: "low", totalControls: 0, implemented: 0, partial: 0, planned: 0, notApplicable: 0, driftDetected: false }));
      await client.getComplianceStatus("my app");
      expect(mockFetch.mock.calls[0][0]).toContain("/gateway/compliance/my%20app");
    });
  });

  describe("generateSsp", () => {
    it("should POST to /gateway/ssp/generate with app and impact", async () => {
      mockFetch.mockResolvedValue(mockResponse({ path: "/tmp/ssp.docx" }));
      const result = await client.generateSsp("my-app", "moderate");
      expect(result).toEqual({ path: "/tmp/ssp.docx" });
      expect(mockFetch).toHaveBeenCalledWith(
        "http://localhost:8080/gateway/ssp/generate",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ app: "my-app", impact: "moderate" }),
        }),
      );
    });
  });

  describe("rotateSecret", () => {
    it("should POST to /gateway/secrets/:name/rotate", async () => {
      mockFetch.mockResolvedValue(mockResponse({ success: true }));
      const result = await client.rotateSecret("db-password");
      expect(result).toEqual({ success: true });
      expect(mockFetch).toHaveBeenCalledWith(
        "http://localhost:8080/gateway/secrets/db-password/rotate",
        expect.objectContaining({ method: "POST" }),
      );
    });

    it("should encode the secret name", async () => {
      mockFetch.mockResolvedValue(mockResponse({ success: true }));
      await client.rotateSecret("secret/name");
      expect(mockFetch.mock.calls[0][0]).toContain("/gateway/secrets/secret%2Fname/rotate");
    });
  });

  describe("getMetrics", () => {
    it("should GET /gateway/metrics/:app", async () => {
      const resp: MetricsResponse = {
        appName: "my-app",
        environment: "prod",
        requestsTotal: 1000,
        requestsPerSecond: 50.5,
        latencyP99: 250,
        errorRate: 0.01,
        uptime: 99.99,
        status: "healthy",
      };
      mockFetch.mockResolvedValue(mockResponse(resp));
      const result = await client.getMetrics("my-app");
      expect(result).toEqual(resp);
      expect(mockFetch).toHaveBeenCalledWith(
        "http://localhost:8080/gateway/metrics/my-app",
        expect.objectContaining({ method: "GET" }),
      );
    });

    it("should encode the app name", async () => {
      mockFetch.mockResolvedValue(mockResponse({ appName: "my app", environment: "dev" }));
      await client.getMetrics("my app");
      expect(mockFetch.mock.calls[0][0]).toContain("/gateway/metrics/my%20app");
    });
  });

  describe("error handling", () => {
    it("should throw on non-200 response", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 400,
        statusText: "Bad Request",
        text: () => Promise.resolve("Invalid deployment request"),
        json: () => Promise.reject(new Error("Not JSON")),
      });

      const client2 = new GatewayClient("http://localhost:8080");
      await expect(client2.getPermissions()).rejects.toThrow(
        "Gateway API error (400): Invalid deployment request",
      );
    });

    it("should handle 204 No Content responses", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 204,
        json: () => Promise.reject(new Error("No content")),
        text: () => Promise.resolve(""),
      });

      const result = await new GatewayClient("http://localhost:8080").deploy({
        app: "test",
        image: "test:1",
        environment: "dev",
      });
      expect(result).toBeUndefined();
    });

    it("should handle network failures", async () => {
      mockFetch.mockRejectedValue(new Error("fetch failed"));

      await expect(client.getPermissions()).rejects.toThrow("fetch failed");
    });

    it("should include auth token when available", async () => {
      const { getToken } = await import("./auth.js");
      vi.mocked(getToken).mockReturnValue("test-token-123");

      mockFetch.mockResolvedValue(mockResponse({}));
      await client.getPermissions();

      const callArgs = mockFetch.mock.calls[0][1] as RequestInit;
      const headers = callArgs.headers as Record<string, string>;
      expect(headers["Authorization"]).toBe("Bearer test-token-123");
    });

    it("should include Content-Type header always", async () => {
      mockFetch.mockResolvedValue(mockResponse({}));
      await client.getPermissions();

      const callArgs = mockFetch.mock.calls[0][1] as RequestInit;
      const headers = callArgs.headers as Record<string, string>;
      expect(headers["Content-Type"]).toBe("application/json");
    });
  });
});

describe("getGatewayClient", () => {
  it("should return a singleton GatewayClient instance", () => {
    const instance1 = getGatewayClient();
    const instance2 = getGatewayClient();
    expect(instance1).toBe(instance2);
    expect(instance1).toBeInstanceOf(GatewayClient);
  });
});
