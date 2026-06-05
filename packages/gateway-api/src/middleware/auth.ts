import * as jose from "jose";
import type { UserClaims, ClearanceLevel } from "@forge/shared";
import type { IncomingMessage } from "node:http";

/**
 * Extended IncomingMessage with authentication claims attached.
 */
export interface AuthenticatedRequest extends IncomingMessage {
  /** Authenticated user claims, set by the auth middleware. */
  claims: UserClaims;
  /** Unique request identifier. */
  requestId: string;
}

/**
 * OIDC token validation and SSO claim extraction middleware.
 *
 * In **development mode** (the default), any Bearer token is accepted and
 * its payload is treated as a JWT-like JSON object containing user claims.
 * This allows the VS Code extension and CLI to work without a real OIDC
 * provider during local development.
 *
 * In **production mode**, the token is validated against the configured
 * OIDC issuer using JWKS.  The JWKS is fetched lazily and cached by the
 * `jose` library.
 *
 * @remarks
 * Set `OIDC_ISSUER_URL` (or `OIDC_ISSUER`) and `OIDC_CLIENT_ID` env vars
 * for production behaviour.  When neither is set, development mode is used.
 *
 * @param req - The incoming HTTP request.
 * @throws {@link AuthError} if the Authorization header is missing or invalid.
 */
export async function authenticate(req: IncomingMessage): Promise<UserClaims> {
  const authHeader = req.headers["authorization"];

  if (!authHeader) {
    throw new AuthError("Missing Authorization header", "MISSING_AUTH");
  }

  const parts = (Array.isArray(authHeader) ? authHeader[0] : authHeader).split(" ");
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== "bearer") {
    throw new AuthError(
      'Authorization header must be "Bearer <token>"',
      "INVALID_AUTH_FORMAT",
    );
  }

  const token = parts[1]!;
  const issuerUrl = process.env.OIDC_ISSUER_URL ?? process.env.OIDC_ISSUER;

  if (issuerUrl) {
    return validateProductionToken(token, issuerUrl);
  }

  return validateDevToken(token);
}

/**
 * Development-mode token validation.
 *
 * The token is base64-decoded and parsed as JSON.  This mimics a JWT
 * payload so that the same claim structure is used in both modes.
 */
function validateDevToken(token: string): UserClaims {
  try {
    // Accept the token as a raw base64-encoded JSON payload (like JWT payload)
    const decoded = Buffer.from(token, "base64url").toString("utf-8");
    const payload = JSON.parse(decoded) as Partial<UserClaims>;

    if (!payload.sub || !payload.email) {
      // Fall back to synthetic claims derived from the token itself
      return createSyntheticClaims(token);
    }

    return {
      sub: payload.sub,
      email: payload.email,
      groups: payload.groups ?? ["developers"],
      clearance: payload.clearance ?? ("internal" as ClearanceLevel),
      department: payload.department ?? "engineering",
      project: payload.project,
      mfaVerified: payload.mfaVerified ?? false,
    };
  } catch {
    // If parsing fails, create synthetic claims for ease of development
    return createSyntheticClaims(token);
  }
}

/**
 * Production-mode token validation against an OIDC issuer using JWKS.
 *
 * Fetches the provider's JWKS, verifies the JWT signature, expiry, issuer,
 * and audience, then extracts user claims from the validated payload.
 *
 * @throws {AuthError} When validation fails.
 */
async function validateProductionToken(
  token: string,
  issuer: string,
): Promise<UserClaims> {
  try {
    const JWKS = jose.createRemoteJWKSet(
      new URL(`${issuer.replace(/\/$/, "")}/.well-known/jwks.json`),
    );

    const clientId = process.env.OIDC_CLIENT_ID;

    const { payload } = await jose.jwtVerify(token, JWKS, {
      issuer,
      audience: clientId ? clientId : undefined,
    });

    return {
      sub: (payload.sub as string) ?? "unknown",
      email: (payload.email as string) ?? `${payload.sub ?? "unknown"}@unknown`,
      groups: (payload.groups as string[]) ?? [],
      clearance: (payload.clearance as ClearanceLevel) ?? "internal",
      department: (payload.department as string) ?? "engineering",
      project: payload.project as string | undefined,
      mfaVerified: (payload.mfa_verified as boolean) ?? false,
    };
  } catch (err) {
    if (err instanceof jose.errors.JWTExpired) {
      throw new AuthError("Token has expired", "TOKEN_EXPIRED");
    }
    if (err instanceof jose.errors.JWTClaimValidationFailed) {
      throw new AuthError(
        `Token claim validation failed: ${err.message}`,
        "TOKEN_CLAIM_INVALID",
      );
    }
    if (err instanceof AuthError) throw err;
    throw new AuthError(
      `Token validation failed: ${(err as Error).message}`,
      "TOKEN_VALIDATION_FAILED",
    );
  }
}

/**
 * Build synthetic claims from an opaque token for developer convenience.
 */
function createSyntheticClaims(token: string): UserClaims {
  return {
    sub: `dev-${token.slice(0, 8)}`,
    email: `dev-${token.slice(0, 8)}@forge.local`,
    groups: ["developers"],
    clearance: "internal",
    department: "engineering",
    mfaVerified: false,
  };
}

// ── Error type ─────────────────────────────────────────────────

/** Thrown by {@link authenticate} when authentication fails. */
export class AuthError extends Error {
  readonly code = "AUTH_ERROR";
  readonly reasonCode: string;

  constructor(message: string, reasonCode: string) {
    super(message);
    this.name = "AuthError";
    this.reasonCode = reasonCode;
  }
}
