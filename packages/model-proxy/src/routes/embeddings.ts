/**
 * Embeddings route handler.
 *
 * Handles POST /v1/embeddings by:
 * 1. Validating the request body
 * 2. Looking up the model in the registry
 * 3. Resolving the provider
 * 4. Fetching credentials
 * 5. Calling the provider
 * 6. Tracking costs
 * 7. Returning the OpenAI-compatible embedding response
 *
 * @module routes/embeddings
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import type { EmbeddingRequest, EmbeddingResponse, Environment } from "@forge/shared";
import type { ModelRegistryService } from "../services/model-registry.js";
import type { CredentialStore } from "../services/credential-store.js";
import type { AuditLog } from "../services/audit-log.js";
import type { ProviderRegistry } from "../providers/registry.js";
import type { RateLimiter } from "../middleware/rate-limiter.js";
import type { CostTracker } from "../middleware/cost-tracker.js";
import { ProviderError } from "../providers/base.js";

/**
 * Parse and validate the incoming embedding request body.
 *
 * @param body - The parsed JSON body.
 * @returns The validated embedding request.
 * @throws {Error} If the request is invalid.
 */
function parseEmbeddingRequest(body: Record<string, unknown>): EmbeddingRequest {
  if (!body.model || typeof body.model !== "string") {
    throw new Error("'model' is required and must be a string");
  }

  const input = body.input;
  if (!input) {
    throw new Error("'input' is required");
  }

  if (typeof input === "string") {
    return { model: body.model, input };
  }

  if (Array.isArray(input)) {
    for (const item of input) {
      if (typeof item !== "string") {
        throw new Error("Each item in 'input' array must be a string");
      }
    }
    return { model: body.model, input };
  }

  throw new Error("'input' must be a string or array of strings");
}

/**
 * Handle a POST /v1/embeddings request.
 *
 * @param req - The incoming HTTP request.
 * @param res - The server response.
 * @param registry - The model registry service.
 * @param credentials - The credential store.
 * @param auditLog - The audit log service.
 * @param providerRegistry - The provider registry.
 * @param rateLimiter - The rate limiter.
 * @param costTracker - The cost tracker.
 * @param env - The current environment.
 * @param serviceAccount - The authenticated service account.
 */
export async function handleEmbeddings(
  req: IncomingMessage,
  res: ServerResponse,
  registry: ModelRegistryService,
  credentials: CredentialStore,
  auditLog: AuditLog,
  providerRegistry: ProviderRegistry,
  rateLimiter: RateLimiter,
  costTracker: CostTracker,
  env: Environment,
  serviceAccount: string,
): Promise<void> {
  const startTime = Date.now();
  let statusCode = 200;

  try {
    // ---- Parse request body ----
    const body = await parseRequestBody(req);
    const embedRequest = parseEmbeddingRequest(body);

    // ---- Check model is enabled ----
    if (!registry.isModelEnabled(embedRequest.model, env)) {
      statusCode = 403;
      const errorResponse = {
        error: {
          type: "forbidden",
          code: "model_disabled",
          message: `Model '${embedRequest.model}' is not enabled in '${env}' environment`,
        },
      };
      res.writeHead(statusCode, { "Content-Type": "application/json" });
      res.end(JSON.stringify(errorResponse));
      return;
    }

    // ---- Get provider ----
    const providerName = registry.getProvider(embedRequest.model, env);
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
    const rateResult = rateLimiter.check(serviceAccount, embedRequest.model);
    if (!rateResult.allowed) {
      statusCode = 429;
      const errorResponse = {
        error: {
          type: "rate_limit_exceeded",
          code: "rate_limited",
          message: `Rate limit exceeded for model '${embedRequest.model}'`,
          retryAfter: rateResult.retryAfter,
        },
      };
      res.writeHead(statusCode, { "Content-Type": "application/json" });
      res.end(JSON.stringify(errorResponse));
      return;
    }

    // ---- Fetch credentials ----
    const creds = await credentials.getCredentials(providerName);

    // ---- Call provider ----
    rateLimiter.record(serviceAccount, embedRequest.model);
    const providerResponse = await provider.embedding(embedRequest, creds);

    // ---- Track costs ----
    const costs = registry.getModelCosts(embedRequest.model, env);
    costTracker.track(
      serviceAccount,
      embedRequest.model,
      providerResponse.promptTokens,
      0, // No completion tokens for embeddings
      costs.costPerTokenInput,
      0,
    );

    // ---- Build response ----
    const latencyMs = Date.now() - startTime;

    const response: EmbeddingResponse = {
      model: providerResponse.model,
      data: providerResponse.embeddings.map((embedding, index) => ({
        embedding,
        index,
      })),
      usage: {
        promptTokens: providerResponse.promptTokens,
        totalTokens: providerResponse.totalTokens,
      },
    };

    // ---- Send response ----
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(response));

    // ---- Audit log ----
    await auditLog.log({
      id: `audit_${Date.now()}`,
      event: "model_access",
      serviceAccount,
      model: embedRequest.model,
      provider: providerName,
      method: "POST",
      path: "/v1/embeddings",
      statusCode: 200,
      latencyMs,
      promptTokens: providerResponse.promptTokens,
      completionTokens: 0,
      totalTokens: providerResponse.totalTokens,
      isSafe: true,
      outputFlagged: false,
      flaggedPatterns: [],
      environment: env,
      requestId: `req_${Date.now()}`,
    });
  } catch (err) {
    statusCode = err instanceof ProviderError ? (err.statusCode ?? 502) : 500;

    const errorResponse = {
      error: {
        type: statusCode === 502 ? "upstream_error" : "internal_error",
        code: err instanceof ProviderError ? "provider_error" : "internal_error",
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
