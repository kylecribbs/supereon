import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { execSync } from "node:child_process";
import chalk from "chalk";
import type { UserClaims } from "@forge/shared";
import { createSpinner } from "./spinner.js";

/**
 * Path to the directory where auth tokens are stored.
 */
const FORGE_DIR = join(homedir(), ".forge");

/**
 * Path to the stored token file.
 */
const TOKEN_PATH = join(FORGE_DIR, "token");

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * Stored authentication token with metadata.
 */
interface StoredToken {
  accessToken: string;
  idToken?: string;
  expiresAt: number;
  claims?: UserClaims;
}

/**
 * OIDC well-known configuration.
 */
interface OIDCWellKnown {
  authorization_endpoint: string;
  token_endpoint: string;
  device_authorization_endpoint?: string;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Returns the OIDC issuer URL, defaults to the Forge SSO provider.
 */
function getIssuerUrl(): string {
  return (
    process.env.FORGE_SSO_URL ??
    "https://sso.forge.sh/auth/realms/forge"
  );
}

/**
 * Returns the OIDC client ID.
 */
function getClientId(): string {
  return process.env.FORGE_CLIENT_ID ?? "forge-cli";
}

/**
 * Fetches the OIDC well-known configuration from the issuer.
 */
async function getOidcConfig(): Promise<OIDCWellKnown> {
  const issuer = getIssuerUrl();
  const url = `${issuer.replace(/\/+$/, "")}/.well-known/openid-configuration`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `Failed to fetch OIDC configuration: ${response.statusText}`,
    );
  }
  return response.json() as Promise<OIDCWellKnown>;
}

/**
 * Opens a URL in the default browser.
 */
function openBrowser(url: string): void {
  const platform = process.platform;
  try {
    if (platform === "darwin") {
      execSync(`open "${url}"`, { stdio: "ignore" });
    } else if (platform === "win32") {
      execSync(`start "" "${url}"`, { stdio: "ignore" });
    } else {
      execSync(`xdg-open "${url}"`, { stdio: "ignore" });
    }
  } catch {
    console.log(chalk.yellow("\n  Please open the following URL in your browser:"));
    console.log(chalk.cyan(`  ${url}\n`));
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Initiates an SSO OIDC login using the device authorization flow.
 *
 * 1. Fetches OIDC configuration from the issuer.
 * 2. Starts a local HTTP server to receive the callback.
 * 3. Opens the browser for user authentication.
 * 4. Exchanges the authorization code for tokens.
 * 5. Stores the token locally.
 */
export async function login(): Promise<void> {
  const spinner = createSpinner("Starting SSO login...");
  spinner.start();

  try {
    const oidc = await getOidcConfig();
    const clientId = getClientId();

    // Generate a unique state parameter for CSRF protection
    const state = randomBytes(16).toString("hex");

    // Start a local server to receive the callback
    const redirectPort = 18432;
    const redirectUri = `http://localhost:${redirectPort}/callback`;

    // Create authorization URL
    const authUrl = new URL(oidc.authorization_endpoint);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("client_id", clientId);
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("scope", "openid profile email roles");

    const tokenPromise = new Promise<StoredToken>((resolve, reject) => {
      const server = createServer(async (req, res) => {
        const url = new URL(req.url ?? "/", `http://localhost:${redirectPort}`);

        if (url.pathname === "/callback") {
          const code = url.searchParams.get("code");
          const returnedState = url.searchParams.get("state");

          if (!code) {
            res.writeHead(400, { "Content-Type": "text/html" });
            res.end("<h1>Authorization failed</h1><p>No code returned.</p>");
            reject(new Error("No authorization code returned"));
            return;
          }

          if (returnedState !== state) {
            res.writeHead(400, { "Content-Type": "text/html" });
            res.end("<h1>State mismatch</h1>");
            reject(new Error("State parameter mismatch"));
            return;
          }

          // Exchange code for tokens
          const tokenResponse = await fetch(oidc.token_endpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: new URLSearchParams({
              grant_type: "authorization_code",
              code,
              redirect_uri: redirectUri,
              client_id: clientId,
            }),
          });

          if (!tokenResponse.ok) {
            res.writeHead(500, { "Content-Type": "text/html" });
            res.end("<h1>Token exchange failed</h1>");
            reject(
              new Error(
                `Token exchange failed: ${tokenResponse.statusText}`,
              ),
            );
            return;
          }

          const tokenData = (await tokenResponse.json()) as {
            access_token: string;
            id_token?: string;
            expires_in: number;
          };

          // Decode the ID token to extract claims
          let claims: UserClaims | undefined;
          if (tokenData.id_token) {
            const payload = tokenData.id_token.split(".")[1];
            if (payload) {
              const decoded = JSON.parse(
                Buffer.from(payload, "base64url").toString("utf-8"),
              );
              claims = {
                sub: decoded.sub ?? "",
                email: decoded.email ?? "",
                groups: decoded.groups ?? [],
                clearance: decoded.clearance ?? "internal",
                department: decoded.department ?? "",
                project: decoded.project,
                mfaVerified: decoded.mfaVerified ?? false,
              };
            }
          }

          const stored: StoredToken = {
            accessToken: tokenData.access_token,
            idToken: tokenData.id_token,
            expiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
            claims,
          };

          res.writeHead(200, { "Content-Type": "text/html" });
          res.end(
            "<h1>Authentication successful!</h1><p>You can close this window.</p>",
          );

          server.close();
          resolve(stored);
        }
      });

      server.listen(redirectPort, () => {
        spinner.succeed("Browser opened for SSO login");
        console.log(chalk.dim(`  Waiting for callback on http://localhost:${redirectPort}/callback`));
        openBrowser(authUrl.toString());
      });

      server.on("error", (err) => {
        reject(new Error(`Failed to start callback server: ${err.message}`));
      });
    });

    const token = await tokenPromise;
    saveToken(token);
  } catch (error) {
    spinner.fail("SSO login failed");
    throw error;
  }
}

/**
 * Saves the authentication token to disk.
 *
 * @param token - Token data to persist.
 */
function saveToken(token: StoredToken): void {
  if (!existsSync(FORGE_DIR)) {
    mkdirSync(FORGE_DIR, { recursive: true });
  }
  writeFileSync(TOKEN_PATH, JSON.stringify(token, null, 2), "utf-8");
}

/**
 * Retrieves the stored authentication token, or `null` if not logged in.
 *
 * @returns The stored token, or `null`.
 */
export function getToken(): string | null {
  try {
    if (!existsSync(TOKEN_PATH)) {
      return null;
    }
    const raw = readFileSync(TOKEN_PATH, "utf-8");
    const stored: StoredToken = JSON.parse(raw);

    // Check expiration
    if (stored.expiresAt < Date.now()) {
      return null;
    }

    return stored.accessToken;
  } catch {
    return null;
  }
}

/**
 * Checks whether the user is currently authenticated with a valid token.
 *
 * @returns `true` if a valid token exists.
 */
export function isAuthenticated(): boolean {
  return getToken() !== null;
}

/**
 * Returns the user claims decoded from the stored ID token, or `null`.
 *
 * @returns The {@link UserClaims} or `null`.
 */
export function getClaims(): UserClaims | null {
  try {
    if (!existsSync(TOKEN_PATH)) {
      return null;
    }
    const raw = readFileSync(TOKEN_PATH, "utf-8");
    const stored: StoredToken = JSON.parse(raw);
    return stored.claims ?? null;
  } catch {
    return null;
  }
}
