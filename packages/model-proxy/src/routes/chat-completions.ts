/**
 * Chat completions route handler.
 *
 * Handles POST /v1/chat/completions by:
 * 1. Validating the request body
 * 2. Looking up the model in the registry
 * 3. Resolving the provider
 * 4. Fetching credentials
 * 5. Running guardrails on the input
 * 6. Calling the provider
 * 7. Running guardrails on the output
 * 8. Tracking costs
 * 9. Logging the audit entry
 * 10. Returning the OpenAI-compatible response
 *
 * @module routes/chat-completions
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
  ResponseMetadata,
  Environment,
} from "@forge/shared";
import type { ModelRegistryService } from "../services/model-registry.js";
import type { CredentialStore } from "../services/credential-store.js";
import type { CacheBackend } from "../services/cache.js";
import type { AuditLog } from "../services/audit-log.js";
import type { ProviderRegistry } from "../providers/registry.js";
import type { RateLimiter } from "../middleware/rate-limiter.js";
import type { CostTracker } from "../middleware/cost-tracker.js";
import type { IntegrityService } from "../services/integrity.js";
import { checkRequestGuardrails, checkResponseGuardrails, type GuardrailConfig } from "../middleware/guardrails.js";
import { ProviderError } from "../providers/base.js";
import { CircuitBreakerRegistry, CircuitOpenError } from "../services/circuit-breaker.js";

/**
 * Parse and validate the incoming chat completion request body.
 *
 * @param body - The parsed JSON body.
 * @returns The validated chat completion request.
 * @throws {Error} If the request is invalid.
 */
function parseChatCompletionRequest(body: Record<string, unknown>): ChatCompletionRequest {
  if (!body.model || typeof body.model !== "string") {
    throw new Error("'model' is required and must be a string");
  }
  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    throw new Error("'messages' is required and must be a non-empty array");
  }

  for (const msg of body.messages) {
    if (!msg.role || !["system", "user", "assistant"].includes(msg.role as string)) {
      throw new Error("Each message must have a valid role: 'system', 'user', or 'assistant'");
    }
    if (typeof msg.content !== "string") {
      throw new Error("Each message must have a string 'content' field");
    }
  }

  return {
    model: body.model as string,
    messages: body.messages as ChatCompletionRequest["messages"],
    temperature: body.temperature !== undefined ? Number(body.temperature) : undefined,
    maxTokens: body.maxTokens !== undefined ? Number(body.maxTokens) : body.max_tokens !== undefined ? Number(body.max_tokens) : undefined,
    topP: body.topP !== undefined ? Number(body.topP) : body.top_p !== undefined ? Number(body.top_p) : undefined,
    stream: body.stream === true,
  };
}

/**
 * Handle a POST /v1/chat/completions request.
 *
 * @param req - The incoming HTTP request.
 * @param res - The server response.
 * @param registry - The model registry service.
 * @param credentials - The credential store.
 * @param cache - The response cache.
 * @param auditLog - The audit log service.
 * @param providerRegistry - The provider registry.
 * @param rateLimiter - The rate limiter.
 * @param costTracker - The cost tracker.
 * @param env - The current environment.
 * @param serviceAccount - The authenticated service account.
 * @param guardrailConfig - Optional guardrail configuration.
 */
export async function handleChatCompletion(
  req: IncomingMessage,
  res: ServerResponse,
  registry: ModelRegistryService,
  credentials: CredentialStore,
  cache: CacheBackend,
  auditLog: AuditLog,
  providerRegistry: ProviderRegistry,
  rateLimiter: RateLimiter,
  costTracker: CostTracker,
  env: Environment,
  serviceAccount: string,
  guardrailConfig?: Partial<GuardrailConfig>,
  integrityService?: IntegrityService,
): Promise<void> {
  const startTime = Date.now();
  let statusCode = 200;

  try {
    // ---- Parse request body ----
    const body = await parseRequestBody(req);
    const chatRequest = parseChatCompletionRequest(body);

    // ---- Check model is enabled ----
    if (!registry.isModelEnabled(chatRequest.model, env)) {
      statusCode = 403;
      const errorResponse = {
        error: {
          type: "forbidden",
          code: "model_disabled",
          message: `Model '${chatRequest.model}' is not enabled in '${env}' environment`,
        },
      };
      res.writeHead(statusCode, { "Content-Type": "application/json" });
      res.end(JSON.stringify(errorResponse));

      await auditLog.log({
        id: `audit_${Date.now()}`,
        event: "model_access_blocked",
        serviceAccount,
        model: chatRequest.model,
        provider: "openai",
        method: "POST",
        path: "/v1/chat/completions",
        statusCode,
        latencyMs: Date.now() - startTime,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        isSafe: false,
        outputFlagged: false,
        flaggedPatterns: [],
        error: `Model '${chatRequest.model}' is not enabled in '${env}' environment`,
        requestId: `req_${Date.now()}`,
      });
      return;
    }

    // ---- Get provider ----
    const providerName = registry.getProvider(chatRequest.model, env);
    const provider = providerRegistry.get(providerName);

    if (!provider) {
      statusCode = 503;
      const errorResponse = {
        error: {
          type: "service_unavailable",
          code: "provider_not_registered",
          message: `Provider '${providerName}' is not registered`,
        },
      };
      res.writeHead(statusCode, { "Content-Type": "application/json" });
      res.end(JSON.stringify(errorResponse));
      return;
    }

    // ---- Rate limit check ----
    const rateResult = rateLimiter.check(serviceAccount, chatRequest.model);
    if (!rateResult.allowed) {
      statusCode = 429;
      const errorResponse = {
        error: {
          type: "rate_limit_exceeded",
          code: "rate_limited",
          message: `Rate limit exceeded for model '${chatRequest.model}'`,
          retryAfter: rateResult.retryAfter,
        },
      };
      res.writeHead(statusCode, { "Content-Type": "application/json" });
      res.end(JSON.stringify(errorResponse));
      return;
    }

    // ---- Input guardrails ----
    const requestGuardrailResult = checkRequestGuardrails(
      chatRequest.messages,
      guardrailConfig as GuardrailConfig,
    );

    if (!requestGuardrailResult.allowed) {
      statusCode = 400;
      const errorResponse = {
        error: {
          type: "content_policy_violation",
          code: "guardrail_blocked",
          message: "Request blocked by content guardrails",
          flaggedPatterns: requestGuardrailResult.request.flaggedPatterns,
        },
      };
      res.writeHead(statusCode, { "Content-Type": "application/json" });
      res.end(JSON.stringify(errorResponse));

      await auditLog.log({
        id: `audit_${Date.now()}`,
        event: "guardrail_triggered",
        serviceAccount,
        model: chatRequest.model,
        provider: providerName,
        method: "POST",
        path: "/v1/chat/completions",
        statusCode,
        latencyMs: Date.now() - startTime,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        isSafe: false,
        outputFlagged: true,
        flaggedPatterns: requestGuardrailResult.request.flaggedPatterns,
        requestId: `req_${Date.now()}`,
      });
      return;
    }

    // ---- Check cache ----
    const cacheKey = cache.buildKey(chatRequest.model, chatRequest.messages, chatRequest.temperature);
    const cachedResponse = cache.get(cacheKey);

    if (cachedResponse) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(cachedResponse));
      return;
    }

    // ---- Fetch credentials ----
    const creds = await credentials.getCredentials(providerName);

    // ---- Model integrity check ----
    const modelEntryForIntegrity = registry.getModel(chatRequest.model, env);
    if (integrityService && modelEntryForIntegrity?.hashSha256) {
      const integrityResult = await integrityService.verifyModel(
        chatRequest.model,
        modelEntryForIntegrity.hashSha256,
      );
      if (!integrityResult.verified) {
        statusCode = 400;
        const errorResponse = {
          error: {
            type: "invalid_request_error",
            code: "model_integrity_failed",
            message: `Model integrity check failed for '${chatRequest.model}'`,
          },
        };
        res.writeHead(statusCode, { "Content-Type": "application/json" });
        res.end(JSON.stringify(errorResponse));
        return;
      }
    }

    // ---- Call provider (with circuit breaker and fallback) ----
    rateLimiter.record(serviceAccount, chatRequest.model);

    let fallbackUsed = false;
    let fallbackModel: string | undefined;
    const breaker = CircuitBreakerRegistry.getBreaker(providerName);
    let providerResponse;

    try {
      providerResponse = await breaker.execute(() => provider.chatCompletion(chatRequest, creds));
    } catch (err) {
      // If the circuit is open or the provider failed, try fallback if configured
      const fbModel = modelEntryForIntegrity?.fallback;
      if (
        fbModel &&
        fbModel !== chatRequest.model &&
        registry.isModelEnabled(fbModel, env)
      ) {
        const fbProviderName = registry.getProvider(fbModel, env);
        const fbProvider = providerRegistry.get(fbProviderName);
        if (fbProvider) {
          const fbBreaker = CircuitBreakerRegistry.getBreaker(fbProviderName);
          try {
            providerResponse = await fbBreaker.execute(() => fbProvider.chatCompletion(chatRequest, creds));
            fallbackUsed = true;
            fallbackModel = fbModel;
          } catch {
            // Fallback also failed — re-throw original error
            throw err;
          }
        } else {
          throw err;
        }
      } else {
        throw err;
      }
    }

    // ---- Log fallback event ----
    if (fallbackUsed) {
      await auditLog.log({
        id: `audit_${Date.now()}`,
        event: "model_fallback",
        serviceAccount,
        model: chatRequest.model,
        provider: providerName,
        method: "POST",
        path: "/v1/chat/completions",
        statusCode: 200,
        latencyMs: Date.now() - startTime,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        isSafe: true,
        outputFlagged: false,
        flaggedPatterns: [],
        requestId: `req_${Date.now()}`,
      });
    }

    // ---- Output guardrails ----
    const modelEntry = registry.getModel(chatRequest.model, env);
    const responseGuardrailResult = checkResponseGuardrails(
      providerResponse.content,
      modelEntry?.blockCuiInOutput,
      guardrailConfig as GuardrailConfig,
    );

    // ---- Track costs ----
    const costs = registry.getModelCosts(chatRequest.model, env);
    costTracker.track(
      serviceAccount,
      chatRequest.model,
      providerResponse.promptTokens,
      providerResponse.completionTokens,
      costs.costPerTokenInput,
      costs.costPerTokenOutput,
    );

    const costEntry = costTracker.getEntry(serviceAccount, chatRequest.model);

    // ---- Build response ----
    const latencyMs = Date.now() - startTime;
    const metadata: ResponseMetadata = {
      isSafe: responseGuardrailResult.request.isSafe,
      outputFlagged: responseGuardrailResult.action === "block",
      flaggedPatterns: responseGuardrailResult.response?.flaggedPatterns,
      provider: providerName,
      latencyMs,
      costUsd: costEntry?.costUsd ?? 0,
    };

    const response: ChatCompletionResponse = {
      id: providerResponse.id,
      model: providerResponse.model,
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content: providerResponse.content,
          },
          finishReason: providerResponse.finishReason,
        },
      ],
      usage: {
        promptTokens: providerResponse.promptTokens,
        completionTokens: providerResponse.completionTokens,
        totalTokens: providerResponse.totalTokens,
      },
      metadata,
    };

    // ---- Cache response ----
    if (!responseGuardrailResult.action) {
      cache.set(cacheKey, response);
    }

    // ---- Send response ----
    const responseHeaders: Record<string, string> = { "Content-Type": "application/json" };
    if (fallbackUsed) {
      responseHeaders["X-Fallback-Used"] = "true";
      responseHeaders["X-Fallback-Model"] = fallbackModel!;
    }
    res.writeHead(200, responseHeaders);
    res.end(JSON.stringify(response));

    // ---- Audit log ----
    await auditLog.log({
      id: `audit_${Date.now()}`,
      event: responseGuardrailResult.action === "block" ? "guardrail_triggered" : "model_access",
      serviceAccount,
      model: chatRequest.model,
      provider: providerName,
      method: "POST",
      path: "/v1/chat/completions",
      statusCode: 200,
      latencyMs,
      promptTokens: providerResponse.promptTokens,
      completionTokens: providerResponse.completionTokens,
      totalTokens: providerResponse.totalTokens,
      isSafe: metadata.isSafe,
      outputFlagged: metadata.outputFlagged,
      flaggedPatterns: metadata.flaggedPatterns ?? [],
      costUsd: metadata.costUsd,
      environment: env,
      requestId: `req_${Date.now()}`,
    });
  } catch (err) {
    if (err instanceof CircuitOpenError) {
      statusCode = 503;
    } else if (err instanceof ProviderError) {
      statusCode = err.statusCode ?? 502;
    } else {
      statusCode = 500;
    }

    const errorResponse = {
      error: {
        type: statusCode === 503 ? "service_unavailable" : statusCode === 502 ? "upstream_error" : "internal_error",
        code: err instanceof ProviderError ? "provider_error" : err instanceof CircuitOpenError ? "circuit_open" : "internal_error",
        message: err instanceof Error ? err.message : "Internal server error",
      },
    };

    res.writeHead(statusCode, { "Content-Type": "application/json" });
    res.end(JSON.stringify(errorResponse));
  }
}

/**
 * Parse the JSON body from an incoming HTTP request.
 *
 * @param req - The incoming HTTP request.
 * @returns The parsed JSON body.
 */
function parseRequestBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];

    req.on("data", (chunk: Buffer) => {
      chunks.push(chunk);

      // Limit body size to 10MB
      const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
      if (totalLength > 10 * 1024 * 1024) {
        reject(new Error("Request body too large (max 10MB)"));
      }
    });

    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf-8");

      if (!body) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(body) as Record<string, unknown>);
      } catch {
        reject(new Error("Invalid JSON in request body"));
      }
    });

    req.on("error", (err: Error) => {
      reject(new Error(`Failed to read request body: ${err.message}`));
    });
  });
}
