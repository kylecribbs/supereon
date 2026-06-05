/**
 * Model Registry Service.
 *
 * Loads and manages the model registry configuration that maps model names
 * to their provider, endpoint, rate limits, cost, and approval status.
 *
 * Configuration is loaded from:
 * 1. A YAML file mounted from a ConfigMap at `/config/model-registry.yaml`
 * 2. (Future) A Kubernetes CRD watched via the K8s API
 *
 * @module services/model-registry
 */

import { readFileSync, existsSync } from "node:fs";
import { parse as parseYaml } from "yaml";
import type { ModelEntry, ModelProvider, Environment } from "@forge/shared";

/**
 * Loaded model registry data: maps environment → model name → ModelEntry.
 */
interface RegistryData {
  environments: Map<Environment, Map<string, ModelEntry>>;
}

/**
 * Service for loading and querying the model registry configuration.
 *
 * @example
 * ```typescript
 * const registry = new ModelRegistryService("/config/model-registry.yaml");
 * await registry.load();
 * const model = registry.getModel("gpt-4", "production");
 * ```
 */
export class ModelRegistryService {
  private data: RegistryData = { environments: new Map() };
  private loaded = false;

  /**
   * @param configPath - Path to the YAML model registry configuration file.
   */
  constructor(private readonly configPath: string) {}

  /**
   * Load the model registry from the configured path.
   *
   * If the file does not exist, a warning is logged and the registry
   * will return empty results. This allows running in development
   * without a model registry ConfigMap.
   *
   * @throws {Error} If the file exists but cannot be parsed.
   */
  async load(): Promise<void> {
    if (!existsSync(this.configPath)) {
      console.warn(
        JSON.stringify({
          level: "warn",
          event: "model_registry_not_found",
          message: `Model registry not found at ${this.configPath}. Running with empty registry.`,
          configPath: this.configPath,
        }),
      );
      this.loaded = true;
      return;
    }

    const content = readFileSync(this.configPath, "utf-8");
    const parsed = parseYaml(content) as Record<string, unknown>;

    if (!parsed || parsed.apiVersion !== "forge.sh/v1" || parsed.kind !== "ModelRegistry") {
      throw new Error(
        `Invalid model registry format at ${this.configPath}: expected apiVersion=forge.sh/v1, kind=ModelRegistry`,
      );
    }

    const spec = parsed.spec as Record<string, unknown> | undefined;
    const environments = spec?.environments as Record<string, { models: ModelEntry[] }> | undefined;

    if (!environments) {
      throw new Error(`Model registry at ${this.configPath} is missing spec.environments`);
    }

    for (const [env, config] of Object.entries(environments)) {
      const models = new Map<string, ModelEntry>();
      for (const entry of (config?.models ?? [])) {
        models.set(entry.name, entry);
      }
      this.data.environments.set(env as Environment, models);
    }

    this.loaded = true;
    console.log(
      JSON.stringify({
        level: "info",
        event: "model_registry_loaded",
        message: `Model registry loaded from ${this.configPath}`,
        environments: Array.from(this.data.environments.keys()),
        modelCount: Array.from(this.data.environments.values()).reduce(
          (sum, m) => sum + m.size,
          0,
        ),
      }),
    );
  }

  /**
   * Get a model entry by name for a specific environment.
   *
   * @param modelName - The model name (e.g., "gpt-4", "claude-3-opus").
   * @param env - The deployment environment.
   * @returns The model entry, or null if not found.
   */
  getModel(modelName: string, env: Environment): ModelEntry | null {
    const envModels = this.data.environments.get(env);
    if (!envModels) return null;
    return envModels.get(modelName) ?? null;
  }

  /**
   * List all model entries for a given environment.
   *
   * @param env - The deployment environment.
   * @returns Array of model entries.
   */
  listModels(env: Environment): ModelEntry[] {
    const envModels = this.data.environments.get(env);
    return envModels ? Array.from(envModels.values()) : [];
  }

  /**
   * Get the provider for a specific model in an environment.
   *
   * @param modelName - The model name.
   * @param env - The deployment environment.
   * @returns The provider identifier.
   * @throws {Error} If the model is not found.
   */
  getProvider(modelName: string, env: Environment): ModelProvider {
    const entry = this.getModel(modelName, env);
    if (!entry) {
      throw new Error(`Model "${modelName}" not found in registry for environment "${env}"`);
    }
    return entry.provider;
  }

  /**
   * Check whether a model is enabled for a given environment.
   *
   * @param modelName - The model name.
   * @param env - The deployment environment.
   * @returns `true` if the model is enabled and approved for the environment.
   */
  isModelEnabled(modelName: string, env: Environment): boolean {
    const entry = this.getModel(modelName, env);
    if (!entry) return false;
    if (!entry.enabled) return false;
    if (entry.approvedFor && !entry.approvedFor.includes(env)) return false;
    return true;
  }

  /**
   * Get the cost per token for a model in an environment.
   *
   * @param modelName - The model name.
   * @param env - The deployment environment.
   * @returns An object with costPerTokenInput and costPerTokenOutput, or zeros.
   */
  getModelCosts(
    modelName: string,
    env: Environment,
  ): { costPerTokenInput: number; costPerTokenOutput: number } {
    const entry = this.getModel(modelName, env);
    return {
      costPerTokenInput: entry?.costPerTokenInput ?? 0,
      costPerTokenOutput: entry?.costPerTokenOutput ?? 0,
    };
  }

  /**
   * Get the rate limit for a model in an environment.
   *
   * @param modelName - The model name.
   * @param env - The deployment environment.
   * @returns Rate limit in requests per minute, or a default of 60.
   */
  getRateLimit(modelName: string, env: Environment): number {
    const entry = this.getModel(modelName, env);
    return entry?.rateLimit ?? 60;
  }

  /**
   * Check whether the registry has been loaded.
   */
  isLoaded(): boolean {
    return this.loaded;
  }

  /**
   * Reload the registry from disk (useful for config reloads).
   */
  async reload(): Promise<void> {
    this.data = { environments: new Map() };
    this.loaded = false;
    await this.load();
  }
}
