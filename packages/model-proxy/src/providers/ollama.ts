/**
 * Ollama provider implementation.
 *
 * Communicates with a local or in-cluster Ollama instance for chat completions
 * and embeddings. No authentication is required since Ollama runs inside the
 * cluster. The base URL defaults to the Kubernetes service name `http://ollama:11434`.
 *
 * @module providers/ollama
 */

import type { ChatCompletionRequest, EmbeddingRequest, ModelProvider as ModelProviderName } from "@forge/shared";
import { ModelProvider, ProviderError, type ProviderResponse, type EmbeddingProviderResponse } from "./base.js";
import {
  toOllamaFormat,
  fromOllamaResponse,
  toOllamaEmbeddingFormat,
  fromOllamaEmbeddingResponse,
} from "../utils/transform.js";

/**
 * Configuration for the Ollama provider.
 */
export interface OllamaProviderConfig {
  /** Base URL for the Ollama API (defaults to http://ollama:11434). */
  baseUrl?: string;
  /** Request timeout in milliseconds (defaults to 120000 — Ollama models load slowly). */
  timeout?: number;
}

/**
 * Ollama model provider adapter.
 *
 * Ollama runs locally/in-cluster and does not require API credentials.
 * The `credentials` parameter is accepted but ignored.
 *
 * @example
 * ```typescript
 * const provider = new OllamaProvider();
 * const response = await provider.chatCompletion(request, {});
 * ```
 */
export class OllamaProvider extends ModelProvider {
  readonly name: ModelProviderName = "ollama";
  readonly baseUrl: string;
  private readonly timeout: number;

  /**
   * @param config - Optional configuration overrides.
   */
  constructor(config: OllamaProviderConfig = {}) {
    super();
    this.baseUrl = config.baseUrl ?? "http://ollama:11434";
    this.timeout = config.timeout ?? 120_000;
  }

  /**
   * Send a chat completion request to Ollama.
   *
   * @param request - Internal chat completion request.
   * @param _credentials - Unused (Ollama requires no auth).
   * @returns Normalized provider response.
   * @throws {ProviderError} On API error, timeout, or network failure.
   */
  async chatCompletion(
    request: ChatCompletionRequest,
    _credentials: Record<string, string>,
  ): Promise<ProviderResponse> {
    const body = toOllamaFormat(request);
    const url = `${this.baseUrl}/api/chat`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => "unknown error");
        throw new ProviderError(
          `Ollama API error: ${response.status} ${response.statusText} — ${errorBody}`,
          response.status,
          "ollama",
        );
      }

      const data = (await response.json()) as Record<string, unknown>;
      return fromOllamaResponse(data);
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if ((err as Error).name === "AbortError") {
        throw new ProviderError("Ollama request timed out", 408, "ollama", err);
      }
      throw new ProviderError(
        `Ollama request failed: ${(err as Error).message}`,
        undefined,
        "ollama",
        err,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Send an embedding request to Ollama.
   *
   * @param request - Internal embedding request.
   * @param _credentials - Unused (Ollama requires no auth).
   * @returns Normalized embedding provider response.
   * @throws {ProviderError} On API error, timeout, or network failure.
   */
  async embedding(
    request: EmbeddingRequest,
    _credentials: Record<string, string>,
  ): Promise<EmbeddingProviderResponse> {
    const body = toOllamaEmbeddingFormat(request.input, request.model);
    const url = `${this.baseUrl}/api/embed`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => "unknown error");
        throw new ProviderError(
          `Ollama embed API error: ${response.status} ${response.statusText} — ${errorBody}`,
          response.status,
          "ollama",
        );
      }

      const data = (await response.json()) as Record<string, unknown>;
      return fromOllamaEmbeddingResponse(data);
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if ((err as Error).name === "AbortError") {
        throw new ProviderError("Ollama embed request timed out", 408, "ollama", err);
      }
      throw new ProviderError(
        `Ollama embed request failed: ${(err as Error).message}`,
        undefined,
        "ollama",
        err,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * List locally available Ollama models by querying the /api/tags endpoint.
   *
   * @param _credentials - Unused.
   * @returns Array of available model names.
   */
  async listModels(_credentials: Record<string, string>): Promise<string[]> {
    try {
      const response = await fetch(`${this.baseUrl}/api/tags`);
      if (!response.ok) return [];
      const data = (await response.json()) as { models?: Array<{ name: string }> };
      return (data.models ?? []).map((m: { name: string }) => m.name);
    } catch {
      return [];
    }
  }
}
