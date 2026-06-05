import { readFileSync, existsSync } from "node:fs";
import { parse as parseYaml } from "yaml";
import type { ModelRegistry, Environment, ModelEntry } from "@forge/shared";
import type { Store } from "../store/types.js";

/**
 * Service for querying the model registry.
 *
 * Models are defined in a YAML configuration file whose path is set
 * via the `MODEL_REGISTRY_PATH` environment variable, defaulting to
 * `./config/model-registry.yaml`.
 *
 * The registry is loaded once at construction and cached in memory.
 */
export class ModelService {
  private registry: ModelRegistry | null = null;
  private registryLoaded = false;
  private readonly configPath: string;

  /**
   * @param _store      - Data store (reserved for future registry persistence).
   * @param configPath  - Optional path to the model registry YAML.
   */
  constructor(
    _store: Store,
    configPath?: string,
  ) {
    this.configPath = configPath ?? process.env.MODEL_REGISTRY_PATH ?? "./config/model-registry.yaml";
  }

  /**
   * Lazy-load the model registry from disk.
   */
  private loadRegistry(): ModelRegistry {
    if (this.registryLoaded && this.registry) return this.registry;

    if (!existsSync(this.configPath)) {
      this.registry = this.emptyRegistry();
      this.registryLoaded = true;
      return this.registry;
    }

    const raw = readFileSync(this.configPath, "utf-8");
    const parsed = parseYaml(raw) as ModelRegistry;

    // Basic structural validation
    if (
      !parsed ||
      parsed.apiVersion !== "forge.sh/v1" ||
      parsed.kind !== "ModelRegistry"
    ) {
      throw new Error(
        `Invalid model registry: expected apiVersion "forge.sh/v1" and kind "ModelRegistry"`,
      );
    }

    this.registry = parsed;
    this.registryLoaded = true;
    return this.registry;
  }

  /**
   * Returns a minimal, empty model registry.
   */
  private emptyRegistry(): ModelRegistry {
    const environments: Record<Environment, { models: ModelEntry[] }> = {
      dev: { models: [] },
      staging: { models: [] },
      production: { models: [] },
    };
    return {
      apiVersion: "forge.sh/v1",
      kind: "ModelRegistry",
      spec: { environments },
    };
  }

  /**
   * Return models grouped by environment.
   *
   * @returns A record keyed by environment name, each containing an array of {@link ModelEntry}.
   */
  getAllModels(): Record<Environment, ModelEntry[]> {
    const registry = this.loadRegistry();
    const envs = registry.spec.environments ?? {};

    // Ensure every known environment is present (even if empty)
    const result: Record<string, ModelEntry[]> = {};
    for (const env of ["dev", "staging", "production"] as Environment[]) {
      result[env] = envs[env]?.models ?? [];
    }

    return result as Record<Environment, ModelEntry[]>;
  }

  /**
   * Return models for a single environment.
   */
  getModelsForEnvironment(env: Environment): ModelEntry[] {
    return this.getAllModels()[env] ?? [];
  }
}
