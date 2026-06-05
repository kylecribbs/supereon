/**
 * Tests for the authentication middleware.
 *
 * Covers both dev mode (base64 JWT decode) and production OIDC mode
 * (with mocked JWKS verification via jose).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { IncomingMessage } from "node:http";

// Mock jose before importing auth module
vi.mock("jose", () => ({
  createRemoteJWKSet: vi.fn().mockReturnValue("mock-jwks"),
  jwtVerify: vi.fn(),
}));

// Static import — env vars are read at call time so we can change them per test
import { authenticate } from "./auth.js";

describe("Auth Middleware", () => {
  function mockRequest(url: string, authHeader?: string): IncomingMessage {
    return {
      url,
      headers: {
        ...(authHeader ? { authorization: authHeader } : {}),
      },
      method: "GET",
    } as unknown as IncomingMessage;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    // Default: no OIDC configured
    delete process.env.OIDC_ISSUER_URL;
    delete process.env.OIDC_AUDIENCE;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // -----------------------------------------------------------------------
  // Dev mode (no OIDC_ISSUER_URL)
  // -----------------------------------------------------------------------
  describe("dev mode (no OIDC_ISSUER_URL)", () => {
    it("authenticates a valid K8s service account token", async () => {
      // A dummy JWT with K8s service account sub claim
      const header = Buffer.from(JSON.stringify({ alg: "RS256", kid: "test" })).toString("base64url");
      const payload = Buffer.from(
        JSON.stringify({
          sub: "system:serviceaccount:default:my-app",
          iss: "kubernetes",
        }),
      ).toString("base64url");
      const token = `${header}.${payload}.fake-signature`;

      const req = mockRequest("/v1/chat/completions", `Bearer ${token}`);
      const result = await authenticate(req);

      expect(result.authenticated).toBe(true);
      expect(result.serviceAccount).toBe("default:my-app");
    });

    it("returns the sub claim as-is when not in K8s format", async () => {
      const header = Buffer.from(JSON.stringify({ alg: "RS256" })).toString("base64url");
      const payload = Buffer.from(
        JSON.stringify({
          sub: "custom-identity",
        }),
      ).toString("base64url");
      const token = `${header}.${payload}.fake-signature`;

      const req = mockRequest("/v1/chat/completions", `Bearer ${token}`);
      const result = await authenticate(req);

      expect(result.authenticated).toBe(true);
      expect(result.serviceAccount).toBe("custom-identity");
    });

    it("rejects missing Authorization header", async () => {
      const req = mockRequest("/v1/chat/completions");
      const result = await authenticate(req);

      expect(result.authenticated).toBe(false);
      expect(result.serviceAccount).toBe("unknown");
      expect(result.reason).toContain("Missing");
    });

    it("rejects malformed Authorization header", async () => {
      const req = mockRequest("/v1/chat/completions", "NotBearer token123");
      const result = await authenticate(req);

      expect(result.authenticated).toBe(false);
      expect(result.reason).toContain("Missing");
    });

    it("rejects tokens with invalid payload", async () => {
      const req = mockRequest("/v1/chat/completions", "Bearer invalid-token-format");
      const result = await authenticate(req);

      expect(result.authenticated).toBe(false);
      expect(result.reason).toContain("Failed to parse");
    });

    it("rejects tokens with missing sub claim", async () => {
      const header = Buffer.from(JSON.stringify({ alg: "RS256" })).toString("base64url");
      const payload = Buffer.from(
        JSON.stringify({
          iss: "kubernetes",
          // no sub
        }),
      ).toString("base64url");
      const token = `${header}.${payload}.fake-signature`;

      const req = mockRequest("/v1/chat/completions", `Bearer ${token}`);
      const result = await authenticate(req);

      expect(result.authenticated).toBe(false);
    });

    // -----------------------------------------------------------------------
    // Health check — always allowed
    // -----------------------------------------------------------------------
    it("allows health checks without authentication", async () => {
      const req = mockRequest("/health");
      const result = await authenticate(req);

      expect(result.authenticated).toBe(true);
      expect(result.serviceAccount).toBe("system:healthcheck");
    });

    it("allows health checks with query string", async () => {
      const req = mockRequest("/health?ready=1");
      const result = await authenticate(req);

      expect(result.authenticated).toBe(true);
      expect(result.serviceAccount).toBe("system:healthcheck");
    });
  });

  // -----------------------------------------------------------------------
  // Production OIDC mode
  // -----------------------------------------------------------------------
  describe("production OIDC mode (OIDC_ISSUER_URL set)", () => {
    beforeEach(() => {
      process.env.OIDC_ISSUER_URL = "https://keycloak.example.com/realms/forge";
      process.env.OIDC_AUDIENCE = "forge-api";
    });

    it("authenticates a valid OIDC token", async () => {
      const { jwtVerify } = await import("jose");
      (jwtVerify as ReturnType<typeof vi.fn>).mockResolvedValue({
        payload: {
          sub: "system:serviceaccount:default:my-app",
          email: "my-app@example.com",
          groups: ["admin", "users"],
          aud: "forge-api",
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
        protectedHeader: { alg: "RS256" },
      });

      const token = "valid.oidc.token.signature";
      const req = mockRequest("/v1/chat/completions", `Bearer ${token}`);
      const result = await authenticate(req);

      expect(result.authenticated).toBe(true);
      expect(result.serviceAccount).toBe("default:my-app");
      expect(result.claims?.email).toBe("my-app@example.com");
      expect(result.claims?.groups).toEqual(["admin", "users"]);
    });

    it("rejects a token with invalid signature", async () => {
      const { jwtVerify } = await import("jose");
      (jwtVerify as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error("signature verification failed"),
      );

      const token = "invalid.signature.token";
      const req = mockRequest("/v1/chat/completions", `Bearer ${token}`);
      const result = await authenticate(req);

      expect(result.authenticated).toBe(false);
      expect(result.reason).toContain("signature verification failed");
    });

    it("rejects an expired token", async () => {
      const { jwtVerify } = await import("jose");
      (jwtVerify as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('"exp" claim timestamp check failed'),
      );

      const token = "expired.token.signature";
      const req = mockRequest("/v1/chat/completions", `Bearer ${token}`);
      const result = await authenticate(req);

      expect(result.authenticated).toBe(false);
      expect(result.reason).toContain("exp");
    });

    it("rejects a token with wrong audience", async () => {
      const { jwtVerify } = await import("jose");
      (jwtVerify as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('"aud" claim mismatch'),
      );

      const token = "wrong.audience.token";
      const req = mockRequest("/v1/chat/completions", `Bearer ${token}`);
      const result = await authenticate(req);

      expect(result.authenticated).toBe(false);
      expect(result.reason).toContain("aud");
    });

    it("rejects a token without sub claim", async () => {
      const { jwtVerify } = await import("jose");
      (jwtVerify as ReturnType<typeof vi.fn>).mockResolvedValue({
        payload: {
          email: "no-sub@example.com",
          // no sub
          aud: "forge-api",
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
        protectedHeader: { alg: "RS256" },
      });

      const token = "no.sub.token.signature";
      const req = mockRequest("/v1/chat/completions", `Bearer ${token}`);
      const result = await authenticate(req);

      expect(result.authenticated).toBe(false);
      expect(result.reason).toContain("sub");
    });

    it("extracts Keycloak realm roles as groups", async () => {
      const { jwtVerify } = await import("jose");
      (jwtVerify as ReturnType<typeof vi.fn>).mockResolvedValue({
        payload: {
          sub: "system:serviceaccount:forge:my-sa",
          realm_access: { roles: ["forge-user", "model-consumer"] },
          aud: "forge-api",
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
        protectedHeader: { alg: "RS256" },
      });

      const token = "keycloak.token.signature";
      const req = mockRequest("/v1/chat/completions", `Bearer ${token}`);
      const result = await authenticate(req);

      expect(result.authenticated).toBe(true);
      expect(result.claims?.groups).toEqual(["forge-user", "model-consumer"]);
    });

    it("uses sub directly when not K8s format", async () => {
      const { jwtVerify } = await import("jose");
      (jwtVerify as ReturnType<typeof vi.fn>).mockResolvedValue({
        payload: {
          sub: "oidc-user-42",
          aud: "forge-api",
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
        protectedHeader: { alg: "RS256" },
      });

      const token = "plain.sub.token.signature";
      const req = mockRequest("/v1/chat/completions", `Bearer ${token}`);
      const result = await authenticate(req);

      expect(result.authenticated).toBe(true);
      expect(result.serviceAccount).toBe("oidc-user-42");
    });
  });

  // -----------------------------------------------------------------------
  // OIDC mode — health checks still work
  // -----------------------------------------------------------------------
  describe("OIDC mode health checks", () => {
    it("allows health checks in OIDC mode without token", async () => {
      process.env.OIDC_ISSUER_URL = "https://keycloak.example.com/realms/forge";

      const req = mockRequest("/health");
      const result = await authenticate(req);

      expect(result.authenticated).toBe(true);
      expect(result.serviceAccount).toBe("system:healthcheck");
    });
  });

  // -----------------------------------------------------------------------
  // Dev mode falls through when OIDC_ISSUER_URL is not set
  // -----------------------------------------------------------------------
  describe("fallback behavior", () => {
    it("uses dev mode when OIDC_ISSUER_URL is not set", async () => {
      delete process.env.OIDC_ISSUER_URL;

      const header = Buffer.from(JSON.stringify({ alg: "RS256" })).toString("base64url");
      const payload = Buffer.from(
        JSON.stringify({
          sub: "system:serviceaccount:default:fallback-app",
        }),
      ).toString("base64url");
      const token = `${header}.${payload}.fake-signature`;

      const req = mockRequest("/v1/chat/completions", `Bearer ${token}`);
      const result = await authenticate(req);

      expect(result.authenticated).toBe(true);
      expect(result.serviceAccount).toBe("default:fallback-app");
      // No claims returned in dev mode
      expect(result.claims).toBeUndefined();
    });
  });
});
