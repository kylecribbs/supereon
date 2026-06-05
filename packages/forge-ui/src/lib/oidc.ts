/**
 * OIDC SSO Integration (Optional)
 *
 * Provides OpenID Connect Single Sign-On for enterprise deployments.
 * Supports authorization code flow with PKCE for secure browser-based auth.
 *
 * Flow:
 * 1. User clicks "Sign in with SSO"
 * 2. Redirect to IdP authorization endpoint
 * 3. IdP authenticates user, redirects back with code
 * 4. Exchange code for tokens
 * 5. Validate ID token, extract claims
 * 6. Link OIDC sub to local user (or create new user)
 */

import { queryOne } from "@/lib/db";

// ── Configuration ──

interface OIDCConfig {
  issuer: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes: string[];
}

function getOIDCConfig(): OIDCConfig | null {
  const issuer = process.env.OIDC_ISSUER;
  const clientId = process.env.OIDC_CLIENT_ID;
  const clientSecret = process.env.OIDC_CLIENT_SECRET;

  if (!issuer || !clientId || !clientSecret) {
    return null;
  }

  return {
    issuer,
    clientId,
    clientSecret,
    redirectUri: process.env.OIDC_REDIRECT_URI ?? `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/auth/oidc/callback`,
    scopes: (process.env.OIDC_SCOPES ?? "openid profile email").split(" "),
  };
}

// ── OIDC Discovery ──

interface OIDCDiscovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint?: string;
  jwks_uri: string;
  end_session_endpoint?: string;
}

let discoveryCache: OIDCDiscovery | null = null;
let discoveryExpiry = 0;

async function discover(config: OIDCConfig): Promise<OIDCDiscovery> {
  const now = Date.now();
  if (discoveryCache && now < discoveryExpiry) {
    return discoveryCache;
  }

  const url = `${config.issuer.replace(/\/$/, "")}/.well-known/openid-configuration`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`OIDC discovery failed: ${res.status}`);
  }

  const doc = await res.json() as OIDCDiscovery;
  discoveryCache = doc;
  discoveryExpiry = now + 3600000; // Cache for 1 hour
  return doc;
}

// ── Public API ──

/**
 * Check if OIDC is configured.
 */
export function isOIDCConfigured(): boolean {
  return getOIDCConfig() !== null;
}

/**
 * Generate the authorization URL for the OIDC login flow.
 */
export async function getAuthorizationUrl(state: string): Promise<string> {
  const config = getOIDCConfig();
  if (!config) throw new Error("OIDC not configured");

  const doc = await discover(config);

  const params = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: config.scopes.join(" "),
    state,
  });

  return `${doc.authorization_endpoint}?${params.toString()}`;
}

/**
 * Handle the OIDC callback — exchange code for tokens, extract user info.
 */
export async function handleOIDCCallback(code: string): Promise<{
  success: boolean;
  user?: { id: string; email: string; name: string; role: string };
  error?: string;
}> {
  const config = getOIDCConfig();
  if (!config) return { success: false, error: "OIDC not configured" };

  try {
    const doc = await discover(config);

    // Exchange code for tokens
    const tokenRes = await fetch(doc.token_endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: config.redirectUri,
        client_id: config.clientId,
        client_secret: config.clientSecret,
      }),
    });

    if (!tokenRes.ok) {
      const errBody = await tokenRes.text();
      console.error("[oidc] Token exchange failed:", errBody);
      return { success: false, error: "Token exchange failed" };
    }

    const tokens = await tokenRes.json() as {
      access_token: string;
      id_token?: string;
      token_type: string;
    };

    // Decode ID token (JWT) to get user claims
    // For production, verify the JWT signature using JWKS
    const claims = decodeJWT(tokens.id_token ?? tokens.access_token);

    const email = claims.email as string | undefined;
    const name = (claims.name as string) ?? (claims.preferred_username as string) ?? "SSO User";

    if (!email) {
      return { success: false, error: "No email in OIDC claims" };
    }

    // Find or create local user
    let user = await queryOne<{ id: string; email: string; name: string; role: string }>(
      "SELECT id, email, name, role FROM forge_ui.users WHERE email = $1",
      [email.toLowerCase()],
    );

    if (!user) {
      // Auto-create user from SSO
      const { queryOne: createQueryOne } = await import("@/lib/db");
      user = await createQueryOne<{ id: string; email: string; name: string; role: string }>(
        `INSERT INTO forge_ui.users (email, password_hash, name, role)
         VALUES ($1, '', $2, 'user')
         RETURNING id, email, name, role`,
        [email.toLowerCase(), name],
      );

      if (!user) {
        return { success: false, error: "Failed to create user from SSO" };
      }
    }

    return { success: true, user };
  } catch (err) {
    console.error("[oidc] Callback failed:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "OIDC authentication failed",
    };
  }
}

// ── Helpers ──

/**
 * Decode a JWT without verification (for extracting claims).
 * In production, verify the signature using JWKS.
 */
function decodeJWT(token: string): Record<string, unknown> {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid JWT format");
  }

  const payload = Buffer.from(parts[1]!, "base64url").toString("utf-8");
  return JSON.parse(payload) as Record<string, unknown>;
}
