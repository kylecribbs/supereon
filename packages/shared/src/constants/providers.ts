import type { ModelProvider } from "../types/models.js";

/**
 * Capability flags describing what a provider supports.
 */
export interface ProviderCapabilities {
  chat: boolean;
  embeddings: boolean;
  streaming: boolean;
  fineTuning: boolean;
}

/**
 * Static metadata for a supported AI model provider.
 */
export interface ProviderInfo {
  name: string;
  baseUrl: string;
  capabilities: ProviderCapabilities;
  /** Default rate limit in requests per minute. */
  defaultRateLimit: number;
  /** Whether this provider supports custom model endpoints. */
  supportsCustomEndpoints: boolean;
}

/**
 * Registry of all supported AI providers and their metadata.
 */
export const PROVIDERS: Record<ModelProvider, ProviderInfo> = {
  openai: {
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    capabilities: { chat: true, embeddings: true, streaming: true, fineTuning: true },
    defaultRateLimit: 60,
    supportsCustomEndpoints: false,
  },
  anthropic: {
    name: "Anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    capabilities: { chat: true, embeddings: false, streaming: true, fineTuning: false },
    defaultRateLimit: 30,
    supportsCustomEndpoints: false,
  },
  aws_bedrock: {
    name: "AWS Bedrock",
    baseUrl: "https://bedrock-runtime.us-east-1.amazonaws.com",
    capabilities: { chat: true, embeddings: true, streaming: true, fineTuning: false },
    defaultRateLimit: 20,
    supportsCustomEndpoints: false,
  },
  ollama: {
    name: "Ollama",
    baseUrl: "http://localhost:11434",
    capabilities: { chat: true, embeddings: true, streaming: true, fineTuning: false },
    defaultRateLimit: 120,
    supportsCustomEndpoints: true,
  },
  azure_openai: {
    name: "Azure OpenAI",
    baseUrl: "https://YOUR_RESOURCE.openai.azure.com",
    capabilities: { chat: true, embeddings: true, streaming: true, fineTuning: true },
    defaultRateLimit: 60,
    supportsCustomEndpoints: true,
  },
};

/**
 * Human-readable display names for each provider.
 */
export const PROVIDER_LABELS: Record<ModelProvider, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  aws_bedrock: "AWS Bedrock",
  ollama: "Ollama (Local)",
  azure_openai: "Azure OpenAI",
};

/**
 * Returns the default base URL for a given provider.
 *
 * @param provider - The model provider.
 * @returns The default base URL string.
 */
export function getProviderBaseUrl(provider: ModelProvider): string {
  return PROVIDERS[provider].baseUrl;
}

/**
 * Checks whether a given provider supports chat completions.
 *
 * @param provider - The model provider.
 * @returns `true` if chat completions are supported.
 */
export function supportsChat(provider: ModelProvider): boolean {
  return PROVIDERS[provider].capabilities.chat;
}

/**
 * Checks whether a given provider supports embeddings.
 *
 * @param provider - The model provider.
 * @returns `true` if embeddings are supported.
 */
export function supportsEmbeddings(provider: ModelProvider): boolean {
  return PROVIDERS[provider].capabilities.embeddings;
}
