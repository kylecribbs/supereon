/**
 * Credential Store Service.
 *
 * Fetches API credentials for AI model providers from one of several sources:
 * 1. **Environment variables** (development) — e.g., `OPENAI_API_KEY`
 * 2. **HashiCorp Vault** (production) — via the Vault HTTP API
 * 3. **Kubernetes Sealed Secrets** — mounted as files at known paths
 *
 * The credential store abstracts the source so that providers and routes
 * don't need to know where credentials come from.
 *
 * @module services/credential-store
 */

import type { ModelProvider } from "@forge/shared";

/**
 * Mapping from provider name to the set of credential keys it requires.
 */
const PROVIDER_CREDENTIAL_KEYS: Record<string, string[]> = {
  openai: ["apiKey"],
  anthropic: ["apiKey"],
  aws_bedrock: [], // Uses AWS SDK credential chain
  ollama: [], // No authentication required
  azure_openai: ["apiKey", "endpoint"],
};

/**
 * Environment variable names mapped to provider credential keys.
 */
const ENV_VAR_MAP: Record<string, { provider: string; key: string }> = {
  OPENAI_API_KEY: { provider: "openai", key: "apiKey" },
  ANTHROPIC_API_KEY: { provider: "anthropic", key: "apiKey" },
  AZURE_OPENAI_API_KEY: { provider: "azure_openai", key: "apiKey" },
  AZURE_OPENAI_ENDPOINT: { provider: "azure_openai", key: "endpoint" },
};

/**
 * Configuration for the credential store.
 */
export interface CredentialStoreConfig {
  /** Whether to use Vault for credential retrieval. */
  useVault: boolean;
  /** Vault server address (e.g., http://vault:8200). */
  vaultAddr?: string;
  /** Vault token (from K8s service account annotation). */
  vaultToken?: string;
  /** Vault secret path (e.g., secret/data/forge/model-proxy). */
  vaultSecretPath?: string;
  /** Kubernetes Sealed Secrets mount path. */
  sealedSecretsPath?: string;
}

/**
 * Service for retrieving API credentials for AI model providers.
 *
 * @example
 * ```typescript
 * const store = new CredentialStore({ useVault: false });
 * const credentials = await store.getCredentials("openai");
 * // { apiKey: "sk-..." }
 * ```
 */
export class CredentialStore {
  private readonly config: CredentialStoreConfig;

  /**
   * @param config - Credential store configuration.
   */
  constructor(config: Partial<CredentialStoreConfig> = {}) {
    this.config = {
      useVault: config.useVault ?? process.env.VAULT_ADDR != null,
      vaultAddr: config.vaultAddr ?? process.env.VAULT_ADDR,
      vaultToken: config.vaultToken ?? process.env.VAULT_TOKEN,
      vaultSecretPath: config.vaultSecretPath ?? process.env.VAULT_SECRET_PATH ?? "secret/data/forge/model-proxy",
      sealedSecretsPath: config.sealedSecretsPath ?? process.env.SEALED_SECRETS_PATH ?? "/etc/secrets",
    };
  }

  /**
   * Retrieve credentials for a given provider.
   *
   * Resolution order:
   * 1. Vault (if configured and enabled)
   * 2. Sealed Secrets mounted files (if configured)
   * 3. Environment variables (fallback)
   *
   * @param provider - The model provider.
   * @returns A map of credential key → value.
   */
  async getCredentials(provider: ModelProvider): Promise<Record<string, string>> {
    // AWS Bedrock uses the SDK credential chain — no explicit credentials needed.
    if (provider === "aws_bedrock") {
      return {};
    }

    // Ollama requires no auth
    if (provider === "ollama") {
      return {};
    }

    // Try Vault first
    if (this.config.useVault && this.config.vaultAddr) {
      try {
        return await this.fetchFromVault(provider);
      } catch (err) {
        console.warn(
          JSON.stringify({
            level: "warn",
            event: "vault_fetch_failed",
            message: `Failed to fetch credentials from Vault for ${provider}`,
            error: (err as Error).message,
          }),
        );
        // Fall through to environment variables
      }
    }

    // Try Sealed Secrets
    try {
      return this.fetchFromSealedSecrets(provider);
    } catch {
      // Fall through to environment variables
    }

    // Fallback: environment variables
    return this.fetchFromEnvironment(provider);
  }

  /**
   * Fetch credentials from HashiCorp Vault via the KV v2 HTTP API.
   *
   * @param provider - The model provider.
   * @returns Credential map.
   */
  private async fetchFromVault(provider: ModelProvider): Promise<Record<string, string>> {
    if (!this.config.vaultAddr || !this.config.vaultToken) {
      throw new Error("Vault address and token are required");
    }

    const url = `${this.config.vaultAddr}/v1/${this.config.vaultSecretPath}`;

    const response = await fetch(url, {
      headers: {
        "X-Vault-Token": this.config.vaultToken,
      },
    });

    if (!response.ok) {
      throw new Error(`Vault API error: ${response.status}`);
    }

    const data = (await response.json()) as {
      data?: { data?: Record<string, string> };
    };

    const secretData = data.data?.data ?? {};
    const keys = PROVIDER_CREDENTIAL_KEYS[provider] ?? [];
    const credentials: Record<string, string> = {};

    for (const key of keys) {
      const value = secretData[`${provider}_${key}`] ?? secretData[key];
      if (value) {
        credentials[key] = value;
      }
    }

    return credentials;
  }

  /**
   * Fetch credentials from Sealed Secrets mounted as files.
   *
   * Expected file structure:
   * ```
   * /etc/secrets/
   *   openai_api_key
   *   anthropic_api_key
   * ```
   *
   * @param provider - The model provider.
   * @returns Credential map.
   */
  private fetchFromSealedSecrets(provider: ModelProvider): Record<string, string> {
    const { readFileSync, existsSync } = require("node:fs") as typeof import("node:fs");
    const path = require("node:path") as typeof import("node:path");

    const keys = PROVIDER_CREDENTIAL_KEYS[provider] ?? [];
    const credentials: Record<string, string> = {};

    for (const key of keys) {
      const filePath = path.join(this.config.sealedSecretsPath!, `${provider}_${key}`);
      if (existsSync(filePath)) {
        credentials[key] = readFileSync(filePath, "utf-8").trim();
      }
    }

    return credentials;
  }

  /**
   * Fetch credentials from environment variables.
   *
   * @param provider - The model provider.
   * @returns Credential map.
   */
  private fetchFromEnvironment(provider: ModelProvider): Record<string, string> {
    const credentials: Record<string, string> = {};

    for (const [envVar, mapping] of Object.entries(ENV_VAR_MAP)) {
      if (mapping.provider === provider) {
        const value = process.env[envVar];
        if (value) {
          credentials[mapping.key] = value;
        }
      }
    }

    return credentials;
  }
}
