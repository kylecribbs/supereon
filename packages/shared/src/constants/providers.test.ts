import { describe, it, expect } from "vitest";
import {
  PROVIDERS,
  PROVIDER_LABELS,
  getProviderBaseUrl,
  supportsChat,
  supportsEmbeddings,
} from "./providers.js";

const KNOWN_PROVIDERS = ["openai", "anthropic", "aws_bedrock", "ollama", "azure_openai"] as const;

describe("PROVIDERS", () => {
  it("contains exactly 5 providers", () => {
    expect(Object.keys(PROVIDERS).length).toBe(5);
  });

  it("contains all known providers", () => {
    for (const p of KNOWN_PROVIDERS) {
      expect(PROVIDERS).toHaveProperty(p);
    }
  });

  it("every provider has the required fields", () => {
    for (const [key, provider] of Object.entries(PROVIDERS)) {
      expect(typeof provider.name).toBe("string");
      expect(provider.name.length).toBeGreaterThan(0);

      expect(typeof provider.baseUrl).toBe("string");
      expect(provider.baseUrl.length).toBeGreaterThan(0);

      expect(provider.capabilities).toBeDefined();
      expect(typeof provider.capabilities.chat).toBe("boolean");
      expect(typeof provider.capabilities.embeddings).toBe("boolean");
      expect(typeof provider.capabilities.streaming).toBe("boolean");
      expect(typeof provider.capabilities.fineTuning).toBe("boolean");

      expect(typeof provider.defaultRateLimit).toBe("number");
      expect(provider.defaultRateLimit).toBeGreaterThan(0);

      expect(typeof provider.supportsCustomEndpoints).toBe("boolean");
    }
  });

  it("openai has expected values", () => {
    const p = PROVIDERS["openai"];
    expect(p.name).toBe("OpenAI");
    expect(p.baseUrl).toBe("https://api.openai.com/v1");
    expect(p.defaultRateLimit).toBe(60);
    expect(p.supportsCustomEndpoints).toBe(false);
  });

  it("ollama has expected values", () => {
    const p = PROVIDERS["ollama"];
    expect(p.name).toBe("Ollama");
    expect(p.baseUrl).toBe("http://localhost:11434");
    expect(p.defaultRateLimit).toBe(120);
    expect(p.supportsCustomEndpoints).toBe(true);
  });

  it("anthropic does not have embeddings", () => {
    expect(PROVIDERS["anthropic"].capabilities.embeddings).toBe(false);
  });

  it("openai and azure_openai support fine-tuning", () => {
    expect(PROVIDERS["openai"].capabilities.fineTuning).toBe(true);
    expect(PROVIDERS["azure_openai"].capabilities.fineTuning).toBe(true);
  });

  it("aws_bedrock supports chat but not fine-tuning", () => {
    expect(PROVIDERS["aws_bedrock"].capabilities.chat).toBe(true);
    expect(PROVIDERS["aws_bedrock"].capabilities.fineTuning).toBe(false);
  });
});

describe("PROVIDER_LABELS", () => {
  it("has the same keys as PROVIDERS", () => {
    expect(Object.keys(PROVIDER_LABELS).sort()).toEqual(Object.keys(PROVIDERS).sort());
  });

  it("every label is a non-empty string", () => {
    for (const [key, label] of Object.entries(PROVIDER_LABELS)) {
      expect(typeof label).toBe("string");
      expect(label.length).toBeGreaterThan(0);
    }
  });

  it("anthropic label is 'Anthropic'", () => {
    expect(PROVIDER_LABELS["anthropic"]).toBe("Anthropic");
  });

  it("aws_bedrock label is 'AWS Bedrock'", () => {
    expect(PROVIDER_LABELS["aws_bedrock"]).toBe("AWS Bedrock");
  });

  it("ollama label includes 'Local'", () => {
    expect(PROVIDER_LABELS["ollama"]).toBe("Ollama (Local)");
  });
});

describe("getProviderBaseUrl", () => {
  it("returns the OpenAI base URL", () => {
    expect(getProviderBaseUrl("openai")).toBe("https://api.openai.com/v1");
  });

  it("returns the Ollama base URL", () => {
    expect(getProviderBaseUrl("ollama")).toBe("http://localhost:11434");
  });

  it("returns the Azure OpenAI base URL", () => {
    expect(getProviderBaseUrl("azure_openai")).toBe("https://YOUR_RESOURCE.openai.azure.com");
  });

  it("returns the AWS Bedrock base URL", () => {
    expect(getProviderBaseUrl("aws_bedrock")).toBe(
      "https://bedrock-runtime.us-east-1.amazonaws.com",
    );
  });

  it("returns the Anthropic base URL", () => {
    expect(getProviderBaseUrl("anthropic")).toBe("https://api.anthropic.com/v1");
  });
});

describe("supportsChat", () => {
  it("returns true for all providers", () => {
    for (const key of Object.keys(PROVIDERS)) {
      expect(supportsChat(key as keyof typeof PROVIDERS)).toBe(true);
    }
  });
});

describe("supportsEmbeddings", () => {
  it("returns true for OpenAI", () => {
    expect(supportsEmbeddings("openai")).toBe(true);
  });

  it("returns false for Anthropic", () => {
    expect(supportsEmbeddings("anthropic")).toBe(false);
  });

  it("returns true for AWS Bedrock", () => {
    expect(supportsEmbeddings("aws_bedrock")).toBe(true);
  });

  it("returns true for Ollama", () => {
    expect(supportsEmbeddings("ollama")).toBe(true);
  });

  it("returns true for Azure OpenAI", () => {
    expect(supportsEmbeddings("azure_openai")).toBe(true);
  });
});
