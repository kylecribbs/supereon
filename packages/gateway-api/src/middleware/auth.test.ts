import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { authenticate, AuthError } from "./auth.js";
import type { IncomingMessage } from "node:http";

// ── Mocks for production OIDC tests ────────────────────────────

const mockJwtVerify = vi.fn();

vi.mock("jose", () => ({
  jwtVerify: (...args: unknown[]) => mockJwtVerify(...args),
  createRemoteJWKSet: vi.fn(() => vi.fn()),
  errors: {
    JWTExpired: class JWTExpired extends Error {
      constructor(m: string) {
        super(m);
        this.name = "JWTExpired";
      }
    },
    JWTClaimValidationFailed: class JWTClaimValidationFailed extends Error {
      constructor(m: string) {
        super(m);
        this.name = "JWTClaimValidationFailed";
      }
    },
  },
}));

// ── Helpers ────────────────────────────────────────────────────

function makeRequest(authHeader?: string): IncomingMessage {
  const headers: Record<string, string | string[]> = {};
  if (authHeader !== undefined) {
    headers["authorization"] = authHeader;
  }
  return { headers } as unknown as IncomingMessage;
}

describe("authenticate", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.AUTH_MODE;
    delete process.env.OIDC_ISSUER_URL;
    delete process.env.OIDC_ISSUER;
    delete process.env.OIDC_CLIENT_ID;
    mockJwtVerify.mockReset();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe("development mode (default)", () => {
    it("should decode a valid base64url-encoded JWT-like token", async () => {
      const payload = {
        sub: "user-123",
        email: "user@forge.local",
        groups: ["platform-engineers"],
        clearance: "confidential",
        department: "platform",
        project: "forge",
        mfaVerified: true,
      };
      const token = Buffer.from(JSON.stringify(payload)).toString("base64url");
      const req = makeRequest(`Bearer ${token}`);

      const claims = await authenticate(req);
      expect(claims.sub).toBe("user-123");
      expect(claims.email).toBe("user@forge.local");
      expect(claims.groups).toEqual(["platform-engineers"]);
      expect(claims.clearance).toBe("confidential");
      expect(claims.department).toBe("platform");
      expect(claims.project).toBe("forge");
      expect(claims.mfaVerified).toBe(true);
    });

    it("should return default groups and clearance for a minimal payload", async () => {
      const payload = { sub: "minimal-user", email: "minimal@forge.local" };
      const token = Buffer.from(JSON.stringify(payload)).toString("base64url");
      const req = makeRequest(`Bearer ${token}`);

      const claims = await authenticate(req);
      expect(claims.sub).toBe("minimal-user");
      expect(claims.email).toBe("minimal@forge.local");
      expect(claims.groups).toEqual(["developers"]);
      expect(claims.clearance).toBe("internal");
      expect(claims.mfaVerified).toBe(false);
    });

    it("should fall back to synthetic claims when JSON parsing fails", async () => {
      const req = makeRequest("Bearer not-a-valid-base64-json");

      const claims = await authenticate(req);
      expect(claims.sub).toMatch(/^dev-/);
      expect(claims.email).toMatch(/@forge\.local$/);
      expect(claims.groups).toEqual(["developers"]);
      expect(claims.clearance).toBe("internal");
      expect(claims.mfaVerified).toBe(false);
    });

    it("should create synthetic claims when sub and email are missing", async () => {
      const payload = { clearance: "classified" };
      const token = Buffer.from(JSON.stringify(payload)).toString("base64url");
      const req = makeRequest(`Bearer ${token}`);

      const claims = await authenticate(req);
      expect(claims.sub).toMatch(/^dev-/);
      expect(claims.email).toMatch(/@forge\.local$/);
    });

    it("should handle empty groups in payload gracefully", async () => {
      const payload = {
        sub: "user",
        email: "user@test.com",
        groups: [],
        clearance: "public",
        department: "test",
        mfaVerified: false,
      };
      const token = Buffer.from(JSON.stringify(payload)).toString("base64url");
      const req = makeRequest(`Bearer ${token}`);

      const claims = await authenticate(req);
      expect(claims.groups).toEqual([]);
    });

    it("should preserve custom department and project", async () => {
      const payload = {
        sub: "custom",
        email: "custom@test.com",
        department: "security",
        project: "audit-tool",
      };
      const token = Buffer.from(JSON.stringify(payload)).toString("base64url");
      const req = makeRequest(`Bearer ${token}`);

      const claims = await authenticate(req);
      expect(claims.department).toBe("security");
      expect(claims.project).toBe("audit-tool");
    });
  });

  describe("error cases", () => {
    it("should throw AuthError when Authorization header is missing", async () => {
      const req = makeRequest();
      await expect(authenticate(req)).rejects.toThrow(AuthError);
      await expect(authenticate(req)).rejects.toThrow("Missing Authorization header");
    });

    it("should throw AuthError when header is not Bearer format", async () => {
      const req = makeRequest("Basic dXNlcjpwYXNz");
      await expect(authenticate(req)).rejects.toThrow(AuthError);
      await expect(authenticate(req)).rejects.toThrow('Authorization header must be "Bearer <token>"');
    });

    it("should throw AuthError when header is malformed (too many parts)", async () => {
      const req = makeRequest("Bearer token1 token2");
      await expect(authenticate(req)).rejects.toThrow(AuthError);
    });

    it("should return synthetic claims when Bearer token is empty string", async () => {
      const req = makeRequest("Bearer ");
      const claims = await authenticate(req);
      expect(claims.sub).toMatch(/^dev-/);
      expect(claims.groups).toEqual(["developers"]);
    });

    it("should handle array-style authorization header", async () => {
      const token = Buffer.from(JSON.stringify({ sub: "arr", email: "arr@test.com" })).toString("base64url");
      const req = {
        headers: { authorization: [`Bearer ${token}`, "extra"] },
      } as unknown as IncomingMessage;

      const claims = await authenticate(req);
      expect(claims.sub).toBe("arr");
    });
  });

  describe("production OIDC mode", () => {
    beforeEach(() => {
      process.env.OIDC_ISSUER_URL = "https://oidc.example.com";
      process.env.OIDC_CLIENT_ID = "forge-client";
    });

    it("should throw AuthError with TOKEN_VALIDATION_FAILED when token is invalid", async () => {
      mockJwtVerify.mockRejectedValueOnce(new Error("invalid signature"));
      const req = makeRequest("Bearer invalid-jwt-token");
      await expect(authenticate(req)).rejects.toThrow(AuthError);
    });

    it("should fall back to dev mode when OIDC_ISSUER_URL is not set", async () => {
      delete process.env.OIDC_ISSUER_URL;
      delete process.env.OIDC_ISSUER;
      const req = makeRequest("Bearer some-token");
      const claims = await authenticate(req);
      expect(claims.sub).toMatch(/^dev-/);
    });

    it("should extract claims from a valid OIDC token", async () => {
      mockJwtVerify.mockResolvedValueOnce({
        payload: {
          sub: "oidc-user-123",
          email: "user@example.com",
          groups: ["platform-engineers"],
          clearance: "confidential",
          department: "platform",
          project: "forge",
          mfa_verified: true,
        },
        protectedHeader: { alg: "RS256" },
      });

      const req = makeRequest("Bearer valid-oidc-token");
      const claims = await authenticate(req);

      expect(claims.sub).toBe("oidc-user-123");
      expect(claims.email).toBe("user@example.com");
      expect(claims.groups).toEqual(["platform-engineers"]);
      expect(claims.clearance).toBe("confidential");
      expect(claims.department).toBe("platform");
      expect(claims.project).toBe("forge");
      expect(claims.mfaVerified).toBe(true);
    });

    it("should reject an expired token", async () => {
      const { errors } = await import("jose");
      mockJwtVerify.mockRejectedValueOnce(new errors.JWTExpired("token expired"));

      const req = makeRequest("Bearer expired-token");
      const err = await authenticate(req).catch((e) => e);
      expect(err).toBeInstanceOf(AuthError);
      expect(err.message).toContain("Token has expired");
    });

    it("should reject a token with wrong audience", async () => {
      const { errors } = await import("jose");
      mockJwtVerify.mockRejectedValueOnce(
        new errors.JWTClaimValidationFailed("audience mismatch", "aud", {
          reason: "unexpected audience",
        }),
      );

      const req = makeRequest("Bearer wrong-aud-token");
      const err = await authenticate(req).catch((e) => e);
      expect(err).toBeInstanceOf(AuthError);
      expect(err.message).toContain("Token claim validation failed");
    });

    it("should fallback to OIDC_ISSUER when OIDC_ISSUER_URL is not set", async () => {
      delete process.env.OIDC_ISSUER_URL;
      process.env.OIDC_ISSUER = "https://oidc-legacy.example.com";

      mockJwtVerify.mockResolvedValueOnce({
        payload: {
          sub: "legacy-user",
          email: "legacy@example.com",
          groups: [],
          clearance: "internal",
          department: "engineering",
          mfa_verified: false,
        },
        protectedHeader: { alg: "RS256" },
      });

      const req = makeRequest("Bearer legacy-token");
      const claims = await authenticate(req);

      expect(claims.sub).toBe("legacy-user");
      expect(claims.email).toBe("legacy@example.com");
    });

    it("should use audience when OIDC_CLIENT_ID is set", async () => {
      process.env.OIDC_CLIENT_ID = "my-app-client";
      mockJwtVerify.mockResolvedValueOnce({
        payload: {
          sub: "audience-user",
          email: "audience@example.com",
          groups: [],
          clearance: "internal",
          department: "engineering",
          mfa_verified: false,
        },
        protectedHeader: { alg: "RS256" },
      });

      const req = makeRequest("Bearer audience-token");
      const claims = await authenticate(req);
      expect(claims.sub).toBe("audience-user");
    });
  });

  describe("AuthError class", () => {
    it("should set name, code, reasonCode, and message", () => {
      const err = new AuthError("Test error", "TEST_CODE");
      expect(err.name).toBe("AuthError");
      expect(err.code).toBe("AUTH_ERROR");
      expect(err.reasonCode).toBe("TEST_CODE");
      expect(err.message).toBe("Test error");
      expect(err).toBeInstanceOf(Error);
    });
  });
});
