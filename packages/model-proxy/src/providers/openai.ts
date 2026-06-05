/**
 * OpenAI provider implementation.
 *
 * Communicates with the OpenAI REST API for chat completions, embeddings,
 * and model listing. Supports streaming (returns first chunk for now)
 * and uses the standard OpenAI response format.
 *
 * @module providers/openai
 */

import type { ChatCompletionRequest, EmbeddingRequest, ModelProvider as ModelProviderName } from "@forge/shared";
import { ModelProvider, ProviderError, type ProviderResponse, type EmbeddingProviderResponse } from "./base.js";
import {
  toOpenAIFormat,
  fromOpenAIResponse,
  toOpenAIEmbeddingFormat,
  fromOpenAIEmbeddingResponse,
} from "../utils/transform.js";

/**
 * Configuration for the OpenAI provider.
 */
export interface OpenAIProviderConfig {
  /** Base URL for the OpenAI API (defaults to https://api.openai.com/v1). */
  baseUrl?: string;
  /** Request timeout in milliseconds (defaults to 60000). */
  timeout?: number;
}

/**
 * OpenAI model provider adapter.
 *
 * @example
 * ```typescript
 * const provider = new OpenAIProvider();
 * const response = await provider.chatCompletion(request, { apiKey: "sk-..." });
 * ```
 */
export class OpenAIProvider extends ModelProvider {
  readonly name: ModelProviderName = "openai";
  readonly baseUrl: string;
  private readonly timeout: number;

  /**
   * @param config - Optional configuration overrides.
   */
  constructor(config: OpenAIProviderConfig = {}) {
    super();
    this.baseUrl = config.baseUrl ?? "https://api.openai.com/v1";
    this.timeout = config.timeout ?? 60_000;
  }

  /**
   * Send a chat completion request to OpenAI.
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
      throw new ProviderError("OpenAI API key is required", 401, "openai");
    }

    const body = toOpenAIFormat(request);
    const url = `${this.baseUrl}/chat/completions`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => "unknown error");
        throw new ProviderError(
          `OpenAI API error: ${response.status} ${response.statusText} — ${errorBody}`,
          response.status,
          "openai",
        );
      }

      const data = (await response.json()) as Record<string, unknown>;
      return fromOpenAIResponse(data);
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if ((err as Error).name === "AbortError") {
        throw new ProviderError("OpenAI request timed out", 408, "openai", err);
      }
      throw new ProviderError(
        `OpenAI request failed: ${(err as Error).message}`,
        undefined,
        "openai",
        err,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Send an embedding request to OpenAI.
   *
   * @param request - Internal embedding request.
   * @param credentials - Must include `apiKey`.
   * @returns Normalized embedding provider response.
   * @throws {ProviderError} On API error, timeout, or network failure.
   */
  async embedding(
    request: EmbeddingRequest,
    credentials: Record<string, string>,
  ): Promise<EmbeddingProviderResponse> {
    const apiKey = credentials.apiKey;
    if (!apiKey) {
      throw new ProviderError("OpenAI API key is required", 401, "openai");
    }

    const body = toOpenAIEmbeddingFormat(request.input, request.model);
    const url = `${this.baseUrl}/embeddings`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => "unknown error");
        throw new ProviderError(
          `OpenAI embeddings API error: ${response.status} ${response.statusText} — ${errorBody}`,
          response.status,
          "openai",
        );
      }

      const data = (await response.json()) as Record<string, unknown>;
      return fromOpenAIEmbeddingResponse(data);
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if ((err as Error).name === "AbortError") {
        throw new ProviderError("OpenAI embeddings request timed out", 408, "openai", err);
      }
      throw new ProviderError(
        `OpenAI embeddings request failed: ${(err as Error).message}`,
        undefined,
        "openai",
        err,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * List available models from OpenAI.
   *
   * @param credentials - Must include `apiKey`.
   * @returns Array of model IDs.
   * @throws {ProviderError} On API error.
   */
  async listModels(credentials: Record<string, string>): Promise<string[]> {
    const apiKey = credentials.apiKey;
    if (!apiKey) {
      throw new ProviderError("OpenAI API key is required", 401, "openai");
    }

    const url = `${this.baseUrl}/models`;

    const response = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    });

    if (!response.ok) {
      throw new ProviderError(
        `OpenAI list models error: ${response.status}`,
        response.status,
        "openai",
      );
    }

    const data = (await response.json()) as { data?: Array<{ id: string }> };
    return (data.data ?? []).map((m: { id: string }) => m.id);
  }
}
