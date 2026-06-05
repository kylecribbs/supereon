/**
 * Request and response transformation functions for all supported AI model providers.
 *
 * Converts between the internal {@link ChatCompletionRequest} / {@link ChatCompletionResponse}
 * format and each provider's native API format. This decouples the proxy's core
 * routing logic from the idiosyncrasies of each provider.
 *
 * @module utils/transform
 */

import type { ChatCompletionRequest, ChatMessage } from "@forge/shared";
import type { ProviderResponse, EmbeddingProviderResponse } from "../providers/base.js";

// ---------------------------------------------------------------------------
// OpenAI Transformations
// ---------------------------------------------------------------------------

/**
 * Transform an internal chat completion request to the OpenAI API format.
 *
 * @param req - Internal chat completion request.
 * @returns Payload ready for POST to OpenAI /v1/chat/completions.
 */
export function toOpenAIFormat(req: ChatCompletionRequest): Record<string, unknown> {
  return {
    model: req.model,
    messages: req.messages.map((msg: ChatMessage) => ({
      role: msg.role,
      content: msg.content,
    })),
    temperature: req.temperature ?? 0.7,
    max_tokens: req.maxTokens ?? 1024,
    top_p: req.topP ?? 1,
    stream: req.stream ?? false,
  };
}

/**
 * Transform an OpenAI chat completion API response to internal {@link ProviderResponse}.
 *
 * @param data - Parsed JSON response from OpenAI.
 * @returns Normalized provider response.
 */
export function fromOpenAIResponse(data: Record<string, unknown>): ProviderResponse {
  const choices = data.choices as Array<Record<string, unknown>> | undefined;
  const choice = choices?.[0];
  const message = choice?.message as Record<string, unknown> | undefined;
  const usage = data.usage as Record<string, unknown> | undefined;
  return {
    id: (data.id as string) ?? "unknown",
    content: (message?.content as string) ?? "",
    model: (data.model as string) ?? "unknown",
    provider: "openai",
    promptTokens: (usage?.prompt_tokens as number) ?? 0,
    completionTokens: (usage?.completion_tokens as number) ?? 0,
    totalTokens: (usage?.total_tokens as number) ?? 0,
    finishReason: (choice?.finish_reason as string) ?? "stop",
  };
}

/**
 * Transform an internal embedding request to the OpenAI embeddings API format.
 *
 * @param input - The text or array of texts to embed.
 * @param model - The model name.
 * @returns Payload ready for POST to OpenAI /v1/embeddings.
 */
export function toOpenAIEmbeddingFormat(
  input: string | string[],
  model: string,
): Record<string, unknown> {
  return {
    model,
    input,
  };
}

/**
 * Transform an OpenAI embedding API response to internal {@link EmbeddingProviderResponse}.
 *
 * @param data - Parsed JSON response from OpenAI.
 * @returns Normalized embedding provider response.
 */
export function fromOpenAIEmbeddingResponse(data: Record<string, unknown>): EmbeddingProviderResponse {
  const items = (data.data as Array<Record<string, unknown>>) ?? [];
  const usage = data.usage as Record<string, unknown> | undefined;
  return {
    embeddings: items.map((item: Record<string, unknown>) => item.embedding as number[]),
    model: (data.model as string) ?? "unknown",
    promptTokens: (usage?.prompt_tokens as number) ?? 0,
    totalTokens: (usage?.total_tokens as number) ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Anthropic Transformations
// ---------------------------------------------------------------------------

/**
 * Anthropic content block types that contain text.
 */
type TextBlock = { type: "text"; text: string };

/**
 * Transform an internal chat completion request to the Anthropic Messages API format.
 *
 * @param req - Internal chat completion request.
 * @returns Payload ready for POST to Anthropic /v1/messages.
 */
export function toAnthropicFormat(req: ChatCompletionRequest): Record<string, unknown> {
  // Anthropic requires alternating user/assistant messages; map roles accordingly.
  const messages = req.messages
    .filter((msg: ChatMessage) => msg.role !== "system")
    .map((msg: ChatMessage) => ({
      role: msg.role === "assistant" ? "assistant" : "user",
      content: msg.content,
    }));

  // Extract system prompt if present.
  const systemMessage = req.messages.find((msg: ChatMessage) => msg.role === "system");

  const payload: Record<string, unknown> = {
    model: req.model,
    max_tokens: req.maxTokens ?? 1024,
    messages,
  };

  if (systemMessage?.content) {
    payload.system = systemMessage.content;
  }

  if (req.temperature !== undefined) {
    payload.temperature = req.temperature;
  }

  if (req.topP !== undefined) {
    payload.top_p = req.topP;
  }

  return payload;
}

/**
 * Transform an Anthropic Messages API response to internal {@link ProviderResponse}.
 *
 * @param data - Parsed JSON response from Anthropic.
 * @returns Normalized provider response.
 */
export function fromAnthropicResponse(data: Record<string, unknown>): ProviderResponse {
  const contentBlocks = (data.content as TextBlock[] | undefined) ?? [];
  const content = contentBlocks
    .filter((b: TextBlock) => b.type === "text")
    .map((b: TextBlock) => b.text)
    .join("\n");

  const usage = data.usage as Record<string, unknown> | undefined;
  const inputTokens = (usage?.input_tokens as number) ?? 0;
  const outputTokens = (usage?.output_tokens as number) ?? 0;

  return {
    id: (data.id as string) ?? "unknown",
    content,
    model: (data.model as string) ?? "unknown",
    provider: "anthropic",
    promptTokens: inputTokens,
    completionTokens: outputTokens,
    totalTokens: inputTokens + outputTokens,
    finishReason: (data.stop_reason as string) ?? "end_turn",
  };
}

// ---------------------------------------------------------------------------
// Ollama Transformations
// ---------------------------------------------------------------------------

/**
 * Transform an internal chat completion request to the Ollama chat API format.
 *
 * @param req - Internal chat completion request.
 * @returns Payload ready for POST to Ollama /api/chat.
 */
export function toOllamaFormat(req: ChatCompletionRequest): Record<string, unknown> {
  return {
    model: req.model,
    messages: req.messages.map((msg: ChatMessage) => ({
      role: msg.role,
      content: msg.content,
    })),
    options: {
      temperature: req.temperature ?? 0.7,
      top_p: req.topP ?? 1,
      num_predict: req.maxTokens ?? 1024,
    },
    stream: req.stream ?? false,
  };
}

/**
 * Transform an Ollama chat API response to internal {@link ProviderResponse}.
 *
 * @param data - Parsed JSON response from Ollama.
 * @returns Normalized provider response.
 */
export function fromOllamaResponse(data: Record<string, unknown>): ProviderResponse {
  const message = data.message as Record<string, unknown> | undefined;
  return {
    id: `ollama-${(data.created_at as string) ?? Date.now()}`,
    content: (message?.content as string) ?? "",
    model: (data.model as string) ?? "unknown",
    provider: "ollama",
    promptTokens: (data.prompt_eval_count as number) ?? 0,
    completionTokens: (data.eval_count as number) ?? 0,
    totalTokens: ((data.prompt_eval_count as number) ?? 0) + ((data.eval_count as number) ?? 0),
    finishReason: data.done ? "stop" : "incomplete",
  };
}

/**
 * Transform an internal embedding request to the Ollama embed API format.
 *
 * @param input - The text or array of texts to embed.
 * @param model - The model name.
 * @returns Payload ready for POST to Ollama /api/embed.
 */
export function toOllamaEmbeddingFormat(
  input: string | string[],
  model: string,
): Record<string, unknown> {
  return {
    model,
    input: Array.isArray(input) ? input : [input],
  };
}

/**
 * Transform an Ollama embed API response to internal {@link EmbeddingProviderResponse}.
 *
 * @param data - Parsed JSON response from Ollama.
 * @returns Normalized embedding provider response.
 */
export function fromOllamaEmbeddingResponse(data: Record<string, unknown>): EmbeddingProviderResponse {
  return {
    embeddings: (data.embeddings as number[][]) ?? [],
    model: (data.model as string) ?? "unknown",
    promptTokens: (data.prompt_eval_count as number) ?? 0,
    totalTokens: (data.prompt_eval_count as number) ?? 0,
  };
}

// ---------------------------------------------------------------------------
// AWS Bedrock Transformations
// ---------------------------------------------------------------------------

/**
 * Transform an internal chat completion request to the AWS Bedrock format
 * (for Anthropic Claude models on Bedrock).
 *
 * Bedrock uses the `InvokeModel` API with a JSON body containing the model-specific
 * payload. For Claude, the payload is the same as the Anthropic Messages API.
 *
 * @param req - Internal chat completion request.
 * @returns Payload ready for Bedrock InvokeModel (Anthropic Claude format).
 */
export function toBedrockClaudeFormat(req: ChatCompletionRequest): Record<string, unknown> {
  return toAnthropicFormat(req);
}

/**
 * Transform an AWS Bedrock InvokeModel response (Claude format) to internal {@link ProviderResponse}.
 *
 * @param data - Parsed JSON response from Bedrock InvokeModel.
 * @returns Normalized provider response.
 */
export function fromBedrockClaudeResponse(data: Record<string, unknown>): ProviderResponse {
  return fromAnthropicResponse(data);
}

/**
 * Transform an internal chat completion request to the Bedrock Titan format.
 *
 * @param req - Internal chat completion request.
 * @returns Payload ready for Bedrock InvokeModel (Amazon Titan format).
 */
export function toBedrockTitanFormat(req: ChatCompletionRequest): Record<string, unknown> {
  return {
    inputText: req.messages.map((msg: ChatMessage) => `[${msg.role.toUpperCase()}]: ${msg.content}`).join("\n"),
    textGenerationConfig: {
      temperature: req.temperature ?? 0.7,
      topP: req.topP ?? 1,
      maxTokenCount: req.maxTokens ?? 1024,
      stopSequences: [],
    },
  };
}

/**
 * Transform a Bedrock Titan response to internal {@link ProviderResponse}.
 *
 * @param data - Parsed JSON response from Bedrock for Titan model.
 * @returns Normalized provider response.
 */
export function fromBedrockTitanResponse(data: Record<string, unknown>): ProviderResponse {
  const results = (data.results as Array<Record<string, unknown>> | undefined) ?? [];
  const first = results[0];

  return {
    id: `bedrock-titan-${Date.now()}`,
    content: (first?.outputText as string) ?? "",
    model: "amazon.titan-text-express-v1",
    provider: "aws_bedrock",
    promptTokens: (first?.inputTokenCount as number) ?? 0,
    completionTokens: (first?.outputTokenCount as number) ?? 0,
    totalTokens: ((first?.inputTokenCount as number) ?? 0) + ((first?.outputTokenCount as number) ?? 0),
    finishReason: (first?.completionReason as string) ?? "FINISH",
  };
}
