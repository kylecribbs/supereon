/**
 * Tests for the provider registry.
 */
import { ProviderRegistry } from "./registry.js";
import { ModelProvider, ProviderError } from "./base.js";
import type { ModelProvider as ModelProviderName } from "@forge/shared";

/**
 * Minimal mock provider for testing the registry.
 */
class MockProvider extends ModelProvider {
  readonly name: ModelProviderName = "openai";
  readonly baseUrl = "https://api.openai.com/v1";

  async chatCompletion(): Promise<never> {
    throw new ProviderError("mock");
  }

  async embedding(): Promise<never> {
    throw new ProviderError("mock");
  }

  async listModels(): Promise<string[]> {
    return ["mock-model"];
  }
}

describe("ProviderRegistry", () => {
  let registry: ProviderRegistry;

  beforeEach(() => {
    registry = new ProviderRegistry();
  });

  // -----------------------------------------------------------------------
  // register
  // -----------------------------------------------------------------------
  it("register adds a provider", () => {
    const provider = new MockProvider();
    registry.register(provider);
    expect(registry.has("openai")).toBe(true);
  });

  it("register overwrites an existing provider with the same name", () => {
    const provider1 = new MockProvider();
    const provider2 = new MockProvider();
    registry.register(provider1);
    registry.register(provider2);
    // Should not throw — overwrite is allowed
    expect(registry.has("openai")).toBe(true);
  });

  it("register accepts different provider types", () => {
    class AnthropicMock extends ModelProvider {
      readonly name: ModelProviderName = "anthropic";
      readonly baseUrl = "https://api.anthropic.com/v1";
      async chatCompletion() { throw new ProviderError("mock"); }
      async embedding() { throw new ProviderError("mock"); }
      async listModels() { return ["claude"]; }
    }
    registry.register(new MockProvider());
    registry.register(new AnthropicMock());
    expect(registry.has("openai")).toBe(true);
    expect(registry.has("anthropic")).toBe(true);
  });

  // -----------------------------------------------------------------------
  // get
  // -----------------------------------------------------------------------
  it("get returns a registered provider", () => {
    const provider = new MockProvider();
    registry.register(provider);
    const retrieved = registry.get("openai");
    expect(retrieved).toBe(provider);
  });

  it("get returns undefined for unregistered provider", () => {
    const retrieved = registry.get("anthropic");
    expect(retrieved).toBeUndefined();
  });

  // -----------------------------------------------------------------------
  // has
  // -----------------------------------------------------------------------
  it("has returns true for registered provider", () => {
    registry.register(new MockProvider());
    expect(registry.has("openai")).toBe(true);
  });

  it("has returns false for unregistered provider", () => {
    expect(registry.has("ollama")).toBe(false);
  });

  // -----------------------------------------------------------------------
  // listProviders
  // -----------------------------------------------------------------------
  it("listProviders returns empty array initially", () => {
    const providers = registry.listProviders();
    expect(providers).toEqual([]);
  });

  it("listProviders returns all registered provider names", () => {
    class AnthropicMock extends ModelProvider {
      readonly name: ModelProviderName = "anthropic";
      readonly baseUrl = "https://api.anthropic.com/v1";
      async chatCompletion() { throw new ProviderError("mock"); }
      async embedding() { throw new ProviderError("mock"); }
      async listModels() { return []; }
    }
    class OllamaMock extends ModelProvider {
      readonly name: ModelProviderName = "ollama";
      readonly baseUrl = "http://localhost:11434";
      async chatCompletion() { throw new ProviderError("mock"); }
      async embedding() { throw new ProviderError("mock"); }
      async listModels() { return []; }
    }

    registry.register(new MockProvider());
    registry.register(new AnthropicMock());
    registry.register(new OllamaMock());

    const providers = registry.listProviders();
    expect(providers).toContain("openai");
    expect(providers).toContain("anthropic");
    expect(providers).toContain("ollama");
    expect(providers.length).toBe(3);
  });

  // -----------------------------------------------------------------------
  // Integration-style: get returns the exact instance
  // -----------------------------------------------------------------------
  it("get returns the exact same provider instance that was registered", () => {
    const provider = new MockProvider();
    registry.register(provider);
    const retrieved = registry.get("openai")!;
    expect(retrieved).toBe(provider);
    expect(retrieved.name).toBe("openai");
    expect(retrieved.baseUrl).toBe("https://api.openai.com/v1");
  });

  // -----------------------------------------------------------------------
  // Multiple registrations with same name — last wins
  // -----------------------------------------------------------------------
  it("last registration wins when same name is registered twice", () => {
    const provider1 = new MockProvider();
    const provider2 = new MockProvider();
    registry.register(provider1);
    registry.register(provider2);
    const retrieved = registry.get("openai");
    expect(retrieved).toBe(provider2); // Last registered
  });
});
