/**
 * Abstract base provider and shared response types for AI model providers.
 *
 * All model providers (OpenAI, Anthropic, Ollama, AWS Bedrock) extend the
 * {@link ModelProvider} abstract class and implement its three methods:
 * `chatCompletion`, `embedding`, and `listModels`.
 *
 * @module providers/base
 */

import type { ChatCompletionRequest, EmbeddingRequest, ModelProvider as ModelProviderName } from "@forge/shared";

// ---------------------------------------------------------------------------
// Response Types
// ---------------------------------------------------------------------------

/**
 * Normalized chat completion response from any provider.
 * All provider adapters must return this shape.
 */
export interface ProviderResponse {
  /** Unique identifier for this completion. */
  id: string;
  /** The generated text content. */
  content: string;
  /** The model name that generated the response. */
  model: string;
  /** The provider name. */
  provider: ModelProviderName;
  /** Number of tokens in the prompt. */
  promptTokens: number;
  /** Number of tokens in the completion. */
  completionTokens: number;
  /** Total tokens used. */
  totalTokens: number;
  /** Reason why generation finished (stop, length, content_filter, etc.). */
  finishReason: string;
}

/**
 * Normalized embedding response from any provider.
 */
export interface EmbeddingProviderResponse {
  /** Array of embedding vectors. */
  embeddings: number[][];
  /** The model name used. */
  model: string;
  /** Number of tokens in the prompt. */
  promptTokens: number;
  /** Total tokens used. */
  totalTokens: number;
}

// ---------------------------------------------------------------------------
// Abstract Provider
// ---------------------------------------------------------------------------

/**
 * Abstract base class for all AI model providers.
 *
 * Each concrete provider implements the communication protocol for its
 * respective AI service. Providers are registered with the
 * {@link ProviderRegistry} and selected at runtime based on the model entry.
 */
export abstract class ModelProvider {
  /**
   * The provider identifier (e.g., "openai", "anthropic").
   */
  abstract readonly name: ModelProviderName;

  /**
   * The base URL for the provider's API.
   * May be overridden per-model via the registry.
   */
  abstract readonly baseUrl: string;

  /**
   * Send a chat completion request to the provider.
   *
   * @param request - The internal chat completion request.
   * @param credentials - Provider-specific API credentials (key-value pairs).
   * @returns A normalized provider response.
   */
  abstract chatCompletion(
    request: ChatCompletionRequest,
    credentials: Record<string, string>,
  ): Promise<ProviderResponse>;

  /**
   * Send an embedding request to the provider.
   *
   * @param request - The internal embedding request.
   * @param credentials - Provider-specific API credentials.
   * @returns A normalized embedding provider response.
   */
  abstract embedding(
    request: EmbeddingRequest,
    credentials: Record<string, string>,
  ): Promise<EmbeddingProviderResponse>;

  /**
   * List available models from the provider.
   *
   * @param credentials - Provider-specific API credentials.
   * @returns An array of model identifiers.
   */
  abstract listModels(credentials: Record<string, string>): Promise<string[]>;
}

/**
 * Error class for provider-specific failures.
 * Wraps HTTP errors, timeouts, and unexpected responses with structured context.
 */
export class ProviderError extends Error {
  /**
   * @param message - Human-readable error description.
   * @param statusCode - HTTP status code from the provider (if applicable).
   * @param provider - The provider name.
   * @param cause - The original error, if any.
   */
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly provider?: ModelProviderName,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}
