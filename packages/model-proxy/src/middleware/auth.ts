/**
 * Authentication middleware.
 *
 * Validates incoming requests by extracting the K8s service account identity
 * from the `Authorization: Bearer` header.
 *
 * ## Production OIDC mode
 *
 * Set `OIDC_ISSUER_URL` environment variable (e.g.,
 * `https://keycloak.example.com/realms/forge`) to enable production OIDC
 * token verification. In this mode, the middleware:
 *
 * 1. Fetches the JWKS from the OIDC provider's well-known endpoint
 * 2. Verifies the JWT signature using the JWKS
 * 3. Checks token expiration (`exp` claim)
 * 4. Validates the audience (`aud` claim) against `OIDC_AUDIENCE`
 * 5. Extracts claims: `sub`, `groups`, `email`
 *
 * ## Dev mode (default)
 *
 * When `OIDC_ISSUER_URL` is NOT set, the middleware falls back to simple
 * base64 decoding of the JWT payload to extract the `sub` claim, suitable
 * for development and testing with K8s service account tokens.
 *
 * @module middleware/auth
 */

import type { IncomingMessage } from "node:http";
import { createRemoteJWKSet, jwtVerify } from "jose";

/**
 * Authentication result returned by the auth middleware.
 */
export interface AuthResult {
  /** Whether the request is authenticated. */
  authenticated: boolean;
  /** The resolved service account name (e.g., "namespace:sa-name"). */
  serviceAccount: string;
  /** Human-readable reason if authentication failed. */
  reason?: string;
  /** OIDC claims extracted from the token (in production mode). */
  claims?: {
    /** Subject (service account). */
    sub: string;
    /** Email from the token, if present. */
    email?: string;
    /** Groups from the token, if present. */
    groups?: string[];
  };
}

// ---------------------------------------------------------------------------
// OIDC Configuration (lazily initialized)
// ---------------------------------------------------------------------------

let jwksCache: ReturnType<typeof createRemoteJWKSet> | null = null;

/**
 * Get the OIDC JWKS endpoint URL.
 * Works with Keycloak and standard OpenID Connect providers.
 */
function getJwksUrl(): string | null {
  const issuer = process.env.OIDC_ISSUER_URL;
  if (!issuer) return null;

  // Keycloak format: {issuer}/protocol/openid-connect/certs
  // Standard: {issuer}/.well-known/openid-configuration → then parse
  // For simplicity, try the standard JWKS URI pattern
  const trimmed = issuer.replace(/\/+$/, "");
  return `${trimmed}/protocol/openid-connect/certs`;
}

/**
 * Get or create the JWKS (JSON Web Key Set) for token verification.
 */
function getJwks(): ReturnType<typeof createRemoteJWKSet> | null {
  if (jwksCache) return jwksCache;

  const jwksUrl = getJwksUrl();
  if (!jwksUrl) return null;

  const url = new URL(jwksUrl);
  jwksCache = createRemoteJWKSet(url);
  return jwksCache;
}

// ---------------------------------------------------------------------------
// Token extraction
// ---------------------------------------------------------------------------

/**
 * Extract the Bearer token from the Authorization header.
 *
 * @param req - The incoming HTTP request.
 * @returns The token string, or null if not present.
 */
function extractBearerToken(req: IncomingMessage): string | null {
  const authHeader = req.headers["authorization"];
  if (!authHeader || typeof authHeader !== "string") {
    return null;
  }
  const parts = authHeader.split(" ");
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== "bearer") {
    return null;
  }
  return parts[1] ?? null;
}

// ---------------------------------------------------------------------------
// Dev-mode token parsing
// ---------------------------------------------------------------------------

/**
 * Parse a Kubernetes service account token to extract the service account name.
 *
 * K8s service account tokens are JWTs. This simply decodes the payload
 * without signature verification and extracts the `sub` claim.
 *
 * @param token - The JWT token string.
 * @returns The service account identifier (e.g., "default:my-app"), or null.
 */
function parseServiceAccountFromToken(token: string): string | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;

    // Base64-decode the payload (second segment)
    const payload = parts[1]!;
    const decoded = Buffer.from(payload, "base64url").toString("utf-8");
    const claims = JSON.parse(decoded) as Record<string, unknown>;

    const sub = claims.sub as string | undefined;
    if (!sub) return null;

    // Expected format: system:serviceaccount:<namespace>:<name>
    const saPattern = /^system:serviceaccount:(.+):(.+)$/;
    const match = sub.match(saPattern);
    if (match) {
      return `${match[1]}:${match[2]}`;
    }

    // Fallback: use the sub claim as-is
    return sub;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Production OIDC verification
// ---------------------------------------------------------------------------

/**
 * Verify a JWT token using the OIDC provider's JWKS.
 *
 * @param token - The JWT token string to verify.
 * @returns The verified claims on success.
 * @throws If the token is invalid, expired, or has a wrong audience.
 */
async function verifyOidcToken(token: string): Promise<{
  sub: string;
  email?: string;
  groups?: string[];
}> {
  const jwks = getJwks();
  if (!jwks) {
    throw new Error("OIDC not configured (OIDC_ISSUER_URL not set)");
  }

  const audience = process.env.OIDC_AUDIENCE;

  const { payload } = await jwtVerify(token, jwks, {
    audience: audience ? audience : undefined,
    algorithms: ["RS256", "RS384", "RS512", "ES256", "ES384", "ES512"],
  });

  const sub = payload.sub;
  if (!sub) {
    throw new Error("Token missing required 'sub' claim");
  }

  // Extract groups claim (may be named "groups" or "realm_access.roles" for Keycloak)
  let groups: string[] | undefined;

  if (Array.isArray(payload.groups)) {
    groups = payload.groups.map(String);
  } else if (payload.realm_access && typeof payload.realm_access === "object") {
    const ra = payload.realm_access as Record<string, unknown>;
    if (Array.isArray(ra.roles)) {
      groups = ra.roles.map(String);
    }
  }

  const email = typeof payload.email === "string" ? payload.email : undefined;

  return { sub, email, groups };
}

/**
 * Attempt to extract a K8s service account name from a projected volume
 * token (file-based). This supports pods that mount service account tokens
 * rather than using the Authorization header.
 *
 * @returns The service account identifier, or null.
 */
function extractServiceAccountFromFile(): string | null {
  try {
    // Standard K8s service account token path
    const tokenPath = "/var/run/secrets/kubernetes.io/serviceaccount/token";
    const fs = require("node:fs") as typeof import("node:fs");
    if (fs.existsSync(tokenPath)) {
      const token = fs.readFileSync(tokenPath, "utf-8").trim();
      if (token) {
        const sa = parseServiceAccountFromToken(token);
        if (sa) return sa;
      }
    }

    // Alternative: read namespace + service account from files
    const namespacePath = "/var/run/secrets/kubernetes.io/serviceaccount/namespace";
    if (fs.existsSync(namespacePath)) {
      const namespace = fs.readFileSync(namespacePath, "utf-8").trim();
      // Default service account name
      return `${namespace}:default`;
    }
  } catch {
    // Graceful — may not be running in K8s
  }
  return null;
}

// ---------------------------------------------------------------------------
// Main authentication function
// ---------------------------------------------------------------------------

/**
 * Authenticate an incoming request.
 *
 * ## Production mode (OIDC_ISSUER_URL set)
 * Verifies the Bearer token against the OIDC provider's JWKS.
 *
 * ## Dev mode (no OIDC_ISSUER_URL)
 * Performs simple base64 JWT payload decoding for K8s service account tokens.
 *
 * ## Health checks
 * Always allowed (returns `system:healthcheck` service account).
 *
 * @param req - The incoming HTTP request.
 * @returns Authentication result with service account info.
 */
export async function authenticate(req: IncomingMessage): Promise<AuthResult> {
  const token = extractBearerToken(req);

  if (!token) {
    // For health checks, allow unauthenticated access
    if (req.url && (req.url === "/health" || req.url.startsWith("/health?"))) {
      return {
        authenticated: true,
        serviceAccount: "system:healthcheck",
      };
    }

    // No Authorization header — try K8s projected service account token
    const fileSa = extractServiceAccountFromFile();
    if (fileSa) {
      return {
        authenticated: true,
        serviceAccount: fileSa,
      };
    }

    return {
      authenticated: false,
      serviceAccount: "unknown",
      reason: "Missing or invalid Authorization header. Expected: Bearer <token>",
    };
  }

  // Production OIDC verification
  const oidcIssuer = process.env.OIDC_ISSUER_URL;
  if (oidcIssuer) {
    try {
      const claims = await verifyOidcToken(token);
      // Map OIDC sub to service account format
      // For K8s service accounts in OIDC, the sub is often:
      //   system:serviceaccount:<namespace>:<name>
      // For other OIDC identities, use the sub as-is
      const saPattern = /^system:serviceaccount:(.+):(.+)$/;
      const match = claims.sub.match(saPattern);
      const serviceAccount = match ? `${match[1]}:${match[2]}` : claims.sub;

      return {
        authenticated: true,
        serviceAccount,
        claims: {
          sub: claims.sub,
          email: claims.email,
          groups: claims.groups,
        },
      };
    } catch (err) {
      return {
        authenticated: false,
        serviceAccount: "unknown",
        reason: `OIDC token verification failed: ${(err as Error).message}`,
      };
    }
  }

  // Dev mode: simple base64 decode
  const serviceAccount = parseServiceAccountFromToken(token);

  if (!serviceAccount) {
    return {
      authenticated: false,
      serviceAccount: "unknown",
      reason: "Failed to parse service account from token",
    };
  }

  return {
    authenticated: true,
    serviceAccount,
  };
}
