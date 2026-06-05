/**
 * Anthropic provider implementation.
 *
 * Communicates with the Anthropic Messages API for chat completions.
 * Note: Anthropic does not currently offer a public embeddings API,
 * so the embedding method throws a {@link ProviderError}.
 *
 * @module providers/anthropic
 */

import type { ChatCompletionRequest, EmbeddingRequest, ModelProvider as ModelProviderName } from "@forge/shared";
import { ModelProvider, ProviderError, type ProviderResponse, type EmbeddingProviderResponse } from "./base.js";
import { toAnthropicFormat, fromAnthropicResponse } from "../utils/transform.js";

/**
 * Configuration for the Anthropic provider.
 */
export interface AnthropicProviderConfig {
  /** Base URL for the Anthropic API (defaults to https://api.anthropic.com/v1). */
  baseUrl?: string;
  /** Anthropic API version header value (defaults to 2023-06-01). */
  apiVersion?: string;
  /** Request timeout in milliseconds (defaults to 60000). */
  timeout?: number;
}

/**
 * Anthropic model provider adapter.
 *
 * @example
 * ```typescript
 * const provider = new AnthropicProvider();
 * const response = await provider.chatCompletion(request, { apiKey: "sk-ant-..." });
 * ```
 */
export class AnthropicProvider extends ModelProvider {
  readonly name: ModelProviderName = "anthropic";
  readonly baseUrl: string;
  private readonly apiVersion: string;
  private readonly timeout: number;

  /**
   * @param config - Optional configuration overrides.
   */
  constructor(config: AnthropicProviderConfig = {}) {
    super();
    this.baseUrl = config.baseUrl ?? "https://api.anthropic.com/v1";
    this.apiVersion = config.apiVersion ?? "2023-06-01";
    this.timeout = config.timeout ?? 60_000;
  }

  /**
   * Send a chat completion request to Anthropic.
   *
   * Anthropic requires the `x-api-key` header for authentication and
   * `anthropic-version` header specifying the API version.
   *
   * @param request - Internal chat completion request.
   * @param credentials - Must include `apiKey`.
   * @returns Normalized provider response.
   * @throws {ProviderError} On API error, timeout, or network failure.
   */
  async chatCompletion(
    request: ChatCompletionRequest,
    credentials: Record<string, string>,
  ): Promise<ProviderResponse> {
    const apiKey = credentials.apiKey;
    if (!apiKey) {
      throw new ProviderError("Anthropic API key is required", 401, "anthropic");
    }

    const body = toAnthropicFormat(request);
    const url = `${this.baseUrl}/messages`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": this.apiVersion,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => "unknown error");
        throw new ProviderError(
          `Anthropic API error: ${response.status} ${response.statusText} — ${errorBody}`,
          response.status,
          "anthropic",
        );
      }

      const data = (await response.json()) as Record<string, unknown>;
      return fromAnthropicResponse(data);
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if ((err as Error).name === "AbortError") {
        throw new ProviderError("Anthropic request timed out", 408, "anthropic", err);
      }
      throw new ProviderError(
        `Anthropic request failed: ${(err as Error).message}`,
        undefined,
        "anthropic",
        err,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Anthropic does not currently support embeddings.
   *
   * @throws {ProviderError} Always thrown — embeddings not supported.
   */
  async embedding(
    _request: EmbeddingRequest,
    _credentials: Record<string, string>,
  ): Promise<EmbeddingProviderResponse> {
    throw new ProviderError("Anthropic does not support embeddings", 400, "anthropic");
  }

  /**
   * Anthropic does not have a public model listing endpoint.
   * Returns a static list of known Claude models.
   *
   * @returns Known Claude model identifiers.
   */
  async listModels(_credentials: Record<string, string>): Promise<string[]> {
    return [
      "claude-opus-4-20250514",
      "claude-sonnet-4-20250514",
      "claude-3-5-sonnet-20241022",
      "claude-3-5-haiku-20241022",
      "claude-3-opus-20240229",
      "claude-3-sonnet-20240229",
      "claude-3-haiku-20240307",
    ];
  }
}
