/**
 * AWS Bedrock provider implementation.
 *
 * Uses the AWS SDK `@aws-sdk/client-bedrock-runtime` to invoke models
 * via the Bedrock Runtime API. Supports multiple model families:
 * - Anthropic Claude (same format as Anthropic Messages API)
 * - Amazon Titan
 * - Cohere Command (RAG/embedding)
 *
 * Uses the AWS SDK's default credential chain (environment variables,
 * ECS/EC2 instance metadata, etc.). No explicit credentials are required
 * when running inside an EKS cluster with an IAM role.
 *
 * @module providers/aws-bedrock
 */

import type {
  ChatCompletionRequest,
  EmbeddingRequest,
  ModelProvider as ModelProviderName,
} from "@forge/shared";
import {
  BedrockRuntimeClient,
  InvokeModelCommand,
  type InvokeModelCommandInput,
} from "@aws-sdk/client-bedrock-runtime";
import { ModelProvider, ProviderError, type ProviderResponse, type EmbeddingProviderResponse } from "./base.js";
import {
  toBedrockClaudeFormat,
  fromBedrockClaudeResponse,
  toBedrockTitanFormat,
  fromBedrockTitanResponse,
} from "../utils/transform.js";

/**
 * Configuration for the AWS Bedrock provider.
 */
export interface BedrockProviderConfig {
  /** AWS region (defaults to AWS_REGION env or us-east-1). */
  region?: string;
  /** Request timeout in milliseconds (defaults to 120000). */
  timeout?: number;
}

/**
 * Internal helper to detect the model family from a model ID string.
 */
function getModelFamily(modelId: string): "claude" | "titan" | "cohere" | "other" {
  const id = modelId.toLowerCase();
  if (id.includes("claude")) return "claude";
  if (id.includes("titan")) return "titan";
  if (id.includes("cohere") || id.includes("command")) return "cohere";
  return "other";
}

/**
 * AWS Bedrock model provider adapter.
 *
 * Uses the AWS SDK to invoke models. Credentials are resolved automatically
 * via the AWS SDK's default credential provider chain.
 *
 * @example
 * ```typescript
 * const provider = new BedrockProvider({ region: "us-west-2" });
 * const response = await provider.chatCompletion(request, {});
 * ```
 */
export class BedrockProvider extends ModelProvider {
  readonly name: ModelProviderName = "aws_bedrock";
  readonly baseUrl: string;
  private readonly region: string;
  private readonly timeout: number;

  /**
   * @param config - Optional configuration overrides.
   */
  constructor(config: BedrockProviderConfig = {}) {
    super();
    this.region = config.region ?? process.env.AWS_REGION ?? "us-east-1";
    this.baseUrl = `https://bedrock-runtime.${this.region}.amazonaws.com`;
    this.timeout = config.timeout ?? 120_000;
  }

  /**
   * Get or create a Bedrock Runtime client for the configured region.
   */
  private getClient(): BedrockRuntimeClient {
    return new BedrockRuntimeClient({
      region: this.region,
      requestHandler: {
        requestTimeout: this.timeout,
      },
    });
  }

  /**
   * Send a chat completion request to AWS Bedrock.
   *
   * Automatically detects the model family and formats the request accordingly.
   *
   * @param request - Internal chat completion request.
   * @param _credentials - Credentials are resolved automatically by the AWS SDK.
   * @returns Normalized provider response.
   * @throws {ProviderError} On API error, timeout, or unsupported model.
   */
  async chatCompletion(
    request: ChatCompletionRequest,
    _credentials: Record<string, string>,
  ): Promise<ProviderResponse> {
    const modelId = request.model;
    const family = getModelFamily(modelId);

    let nativePayload: Record<string, unknown>;
    let contentType: string;

    switch (family) {
      case "claude": {
        nativePayload = toBedrockClaudeFormat(request);
        contentType = "application/json";
        break;
      }
      case "titan": {
        nativePayload = toBedrockTitanFormat(request);
        contentType = "application/json";
        break;
      }
      case "cohere": {
        // Cohere Command model on Bedrock
        nativePayload = {
          modelId,
          prompt: request.messages.map((m) => `[${m.role.toUpperCase()}]: ${m.content}`).join("\n"),
          temperature: request.temperature ?? 0.7,
          p: request.topP ?? 0.75,
          max_tokens: request.maxTokens ?? 1024,
        };
        contentType = "application/json";
        break;
      }
      default: {
        // Generic fallback: assume Anthropic Claude format
        nativePayload = toBedrockClaudeFormat(request);
        contentType = "application/json";
      }
    }

    const client = this.getClient();

    const input: InvokeModelCommandInput = {
      modelId,
      contentType,
      accept: "application/json",
      body: Buffer.from(JSON.stringify(nativePayload)),
    };

    try {
      const command = new InvokeModelCommand(input);
      const response = await client.send(command);

      const bodyStr = Buffer.from(response.body!).toString("utf-8");
      const data = JSON.parse(bodyStr);

      switch (family) {
        case "claude":
          return fromBedrockClaudeResponse(data);
        case "titan":
          return fromBedrockTitanResponse(data);
        case "cohere": {
          const generations = data.generations ?? [];
          const first = generations[0] as { text?: string; finish_reason?: string } | undefined;
          return {
            id: `bedrock-cohere-${Date.now()}`,
            content: first?.text ?? "",
            model: modelId,
            provider: "aws_bedrock",
            promptTokens: 0,
            completionTokens: 0,
            totalTokens: 0,
            finishReason: first?.finish_reason ?? "COMPLETE",
          };
        }
        default:
          return fromBedrockClaudeResponse(data);
      }
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      throw new ProviderError(`Bedrock chat completion failed: ${msg}`, undefined, "aws_bedrock", err);
    }
  }

  /**
   * Send an embedding request to AWS Bedrock.
   *
   * Supports Titan Embeddings and Cohere Embed models on Bedrock.
   *
   * @param request - Internal embedding request.
   * @param _credentials - Credentials are resolved automatically by the AWS SDK.
   * @returns Normalized embedding provider response.
   * @throws {ProviderError} On API error, timeout, or unsupported model.
   */
  async embedding(
    request: EmbeddingRequest,
    _credentials: Record<string, string>,
  ): Promise<EmbeddingProviderResponse> {
    const modelId = request.model;
    const input = Array.isArray(request.input) ? request.input : [request.input];
    const family = getModelFamily(modelId);

    let nativePayload: Record<string, unknown>;
    let contentType = "application/json";

    if (family === "titan") {
      nativePayload = {
        inputText: input[0] ?? "",
      };
    } else if (family === "cohere") {
      nativePayload = {
        texts: input,
        input_type: "search_document",
      };
    } else {
      // Default to Titan-compatible format
      nativePayload = {
        inputText: input[0] ?? "",
      };
    }

    const client = this.getClient();

    const invokeInput: InvokeModelCommandInput = {
      modelId,
      contentType,
      accept: "application/json",
      body: Buffer.from(JSON.stringify(nativePayload)),
    };

    try {
      const command = new InvokeModelCommand(invokeInput);
      const response = await client.send(command);

      const bodyStr = Buffer.from(response.body!).toString("utf-8");
      const data = JSON.parse(bodyStr);

      if (family === "cohere") {
        return {
          embeddings: (data.embeddings ?? []) as number[][],
          model: modelId,
          promptTokens: 0,
          totalTokens: 0,
        };
      }

      // Titan embedding format
      return {
        embeddings: [[data.embedding ?? data.output?.[0] ?? []]] as number[][],
        model: modelId,
        promptTokens: data.inputTextTokenCount ?? 0,
        totalTokens: data.inputTextTokenCount ?? 0,
      };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      throw new ProviderError(`Bedrock embedding failed: ${msg}`, undefined, "aws_bedrock", err);
    }
  }

  /**
   * List available foundation models from AWS Bedrock.
   *
   * @param _credentials - Credentials are resolved automatically.
   * @returns Array of model IDs.
   */
  async listModels(_credentials: Record<string, string>): Promise<string[]> {
    // Note: ListFoundationModelsCommand is in @aws-sdk/client-bedrock, not bedrock-runtime.
    // We return a static list of known Bedrock models. In production, use the ListFoundationModels
    // API via the Bedrock (not Bedrock Runtime) client.
    return [
      "anthropic.claude-3-5-sonnet-20241022-v2:0",
      "anthropic.claude-3-haiku-20240307-v1:0",
      "anthropic.claude-3-opus-20240229-v1:0",
      "amazon.titan-text-express-v1",
      "amazon.titan-embed-text-v2:0",
      "cohere.command-text-v14",
      "cohere.embed-english-v3",
    ];
  }
}
