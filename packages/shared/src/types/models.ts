import type { Environment } from "./config.js";

/**
 * Supported AI model providers.
 */
export type ModelProvider = "openai" | "anthropic" | "aws_bedrock" | "ollama" | "azure_openai";

/**
 * An entry in the model registry specifying a deployable AI model.
 */
export interface ModelEntry {
  name: string;
  provider: ModelProvider;
  modelId?: string;
  endpoint?: string;
  enabled: boolean;
  rateLimit?: number;
  approvedBy?: string;
  approvedAt?: string;
  approvedFor?: Environment[];
  hashSha256?: string;
  fallback?: string;
  baseModel?: string;
  blockCuiInOutput?: boolean;
  costPerTokenInput?: number;
  costPerTokenOutput?: number;
}

/**
 * The top-level model registry configuration.
 */
export interface ModelRegistry {
  apiVersion: "forge.sh/v1";
  kind: "ModelRegistry";
  spec: {
    environments: Record<Environment, { models: ModelEntry[] }>;
  };
}

/**
 * A chat completion request sent to an AI model provider.
 */
export interface ChatCompletionRequest {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  stream?: boolean;
}

/**
 * A single message within a chat conversation.
 */
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/**
 * The response returned from a chat completion request.
 */
export interface ChatCompletionResponse {
  id: string;
  model: string;
  choices: {
    index: number;
    message: ChatMessage;
    finishReason: string;
  }[];
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  metadata: ResponseMetadata;
}

/**
 * Metadata attached to every model response for audit and safety.
 */
export interface ResponseMetadata {
  isSafe: boolean;
  outputFlagged: boolean;
  flaggedPatterns?: string[];
  provider: ModelProvider;
  latencyMs: number;
  costUsd?: number;
}

/**
 * A request to generate text embeddings.
 */
export interface EmbeddingRequest {
  model: string;
  input: string | string[];
}

/**
 * The response from an embedding request.
 */
export interface EmbeddingResponse {
  model: string;
  data: { embedding: number[]; index: number }[];
  usage: { promptTokens: number; totalTokens: number };
}
