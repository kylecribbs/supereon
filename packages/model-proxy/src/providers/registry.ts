/**
 * Provider Registry — manages the set of available AI model providers.
 *
 * Providers are registered once at server startup and looked up by name
 * during request routing. This allows the proxy to support any combination
 * of external AI services.
 *
 * @module providers/registry
 */

import type { ModelProvider as ModelProviderName } from "@forge/shared";
import { ModelProvider } from "./base.js";

/**
 * Registry of all available model providers.
 *
 * Usage:
 * ```typescript
 * const registry = new ProviderRegistry();
 * registry.register(new OpenAIProvider());
 * registry.register(new AnthropicProvider());
 *
 * const provider = registry.get("openai");
 * ```
 */
export class ProviderRegistry {
  /** Internal map of provider name -> provider instance. */
  private providers: Map<ModelProviderName, ModelProvider> = new Map();

  /**
   * Register a provider instance.
   *
   * If a provider with the same name already exists, it will be overwritten.
   *
   * @param provider - The provider instance to register.
   */
  register(provider: ModelProvider): void {
    this.providers.set(provider.name, provider);
  }

  /**
   * Look up a provider by name.
   *
   * @param name - The provider identifier (e.g., "openai").
   * @returns The provider instance, or `undefined` if not registered.
   */
  get(name: ModelProviderName): ModelProvider | undefined {
    return this.providers.get(name);
  }

  /**
   * Return a list of all registered provider names.
   *
   * @returns An array of provider identifiers.
   */
  listProviders(): ModelProviderName[] {
    return Array.from(this.providers.keys());
  }

  /**
   * Check whether a provider is registered.
   *
   * @param name - The provider identifier.
   * @returns `true` if the provider is registered.
   */
  has(name: ModelProviderName): boolean {
    return this.providers.has(name);
  }
}
