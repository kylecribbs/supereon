/**
 * HTTP server setup for the model proxy.
 *
 * Creates a native Node.js HTTP server using `http.createServer()`.
 * Routes incoming requests to the appropriate handler and applies
 * the middleware chain in order:
 *
 *   auth → rate-limiter → guardrails → request-logger → handler → cost-tracker
 *
 * All responses use the OpenAI API format for compatibility.
 *
 * @module server
 */

import http, { type IncomingMessage, type ServerResponse } from "node:http";
import { URL } from "node:url";
import type { Environment } from "@forge/shared";

// Route handlers
import { handleHealth } from "./routes/health.js";
import { handleListModels, handleGetModel } from "./routes/models.js";
import { handleChatCompletion } from "./routes/chat-completions.js";
import { handleEmbeddings } from "./routes/embeddings.js";

// Middleware
import { authenticate } from "./middleware/auth.js";
import { RateLimiter } from "./middleware/rate-limiter.js";
import { logRequest } from "./middleware/request-logger.js";
import { CostTracker } from "./middleware/cost-tracker.js";

// Services
import { ModelRegistryService } from "./services/model-registry.js";
import { CredentialStore } from "./services/credential-store.js";
import { ResponseCache } from "./services/cache.js";
import { AuditLog } from "./services/audit-log.js";

// Providers
import { ProviderRegistry } from "./providers/registry.js";
import { OpenAIProvider } from "./providers/openai.js";
import { AnthropicProvider } from "./providers/anthropic.js";
import { OllamaProvider } from "./providers/ollama.js";
import { BedrockProvider } from "./providers/aws-bedrock.js";

// ---------------------------------------------------------------------------
// Global singletons
// ---------------------------------------------------------------------------

const providerRegistry = new ProviderRegistry();
const rateLimiter = new RateLimiter();
const costTracker = new CostTracker();
const credentialStore = new CredentialStore();
const responseCache = new ResponseCache();
const auditLog = new AuditLog();

/**
 * Get the singleton cost tracker (for graceful shutdown flushing).
 */
export function getCostTracker(): CostTracker {
  return costTracker;
}

/**
 * Get the singleton audit log (for graceful shutdown flushing).
 */
export function getAuditLog(): AuditLog {
  return auditLog;
}

// ---------------------------------------------------------------------------
// Provider registration
// ---------------------------------------------------------------------------

function registerProviders(): void {
  providerRegistry.register(new OpenAIProvider());
  providerRegistry.register(new AnthropicProvider());
  providerRegistry.register(new OllamaProvider());
  providerRegistry.register(new BedrockProvider());

  console.log(
    JSON.stringify({
      level: "info",
      event: "providers_registered",
      providers: providerRegistry.listProviders(),
    }),
  );
}

// ---------------------------------------------------------------------------
// Parse URL path segments
// ---------------------------------------------------------------------------

/**
 * Parse the pathname into segments for routing.
 *
 * @param url - The request URL string.
 * @returns Array of path segments.
 */
function parsePath(url: string | undefined): string[] {
  if (!url) return [];
  const parsed = new URL(url, "http://localhost");
  return parsed.pathname.split("/").filter(Boolean);
}

// ---------------------------------------------------------------------------
// Request handler
// ---------------------------------------------------------------------------

/**
 * Main request handler for the HTTP server.
 *
 * Routes requests based on method + path and applies the middleware chain.
 *
 * @param req - The incoming HTTP request.
 * @param res - The server response.
 * @param env - The deployment environment.
 * @param registry - The model registry service.
 */
async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  env: Environment,
  registry: ModelRegistryService,
): Promise<void> {
  const startTime = Date.now();
  const method = req.method ?? "GET";
  const segments = parsePath(req.url);

  // ---- Auth ----
  const authResult = await authenticate(req);
  if (!authResult.authenticated) {
    const latencyMs = Date.now() - startTime;
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        error: {
          type: "authentication_error",
          code: "invalid_auth",
          message: authResult.reason,
        },
      }),
    );

    logRequest({
      level: "warn",
      event: "auth_failed",
      timestamp: new Date().toISOString(),
      method,
      path: req.url ?? "/",
      statusCode: 401,
      latencyMs,
      serviceAccount: authResult.serviceAccount,
    });
    return;
  }

  // ---- Health check (no rate limit / guardrails) ----
  if (method === "GET" && segments[0] === "health") {
    handleHealth(req, res);
    const latencyMs = Date.now() - startTime;
    logRequest({
      level: "info",
      event: "request",
      timestamp: new Date().toISOString(),
      method,
      path: req.url ?? "/",
      statusCode: 200,
      latencyMs,
      serviceAccount: authResult.serviceAccount,
    });
    return;
  }

  // ---- API v1 routes ----
  if (segments[0] === "v1") {
    const resource = segments[1];

    // GET /v1/models
    if (method === "GET" && resource === "models" && !segments[2]) {
      handleListModels(req, res, registry, env);
      const latencyMs = Date.now() - startTime;
      logRequest({
        level: "info",
        event: "request",
        timestamp: new Date().toISOString(),
        method,
        path: req.url ?? "/",
        statusCode: 200,
        latencyMs,
        serviceAccount: authResult.serviceAccount,
      });
      return;
    }

    // GET /v1/models/:model
    if (method === "GET" && resource === "models" && segments[2]) {
      handleGetModel(req, res, registry, env, segments[2]);
      const latencyMs = Date.now() - startTime;
      logRequest({
        level: "info",
        event: "request",
        timestamp: new Date().toISOString(),
        method,
        path: req.url ?? "/",
        statusCode: 200,
        latencyMs,
        serviceAccount: authResult.serviceAccount,
      });
      return;
    }

    // POST /v1/chat/completions
    if (method === "POST" && resource === "chat" && segments[2] === "completions") {
      await handleChatCompletion(
        req,
        res,
        registry,
        credentialStore,
        responseCache,
        auditLog,
        providerRegistry,
        rateLimiter,
        costTracker,
        env,
        authResult.serviceAccount,
      );

      const latencyMs = Date.now() - startTime;
      logRequest({
        level: "info",
        event: "request",
        timestamp: new Date().toISOString(),
        method,
        path: req.url ?? "/",
        statusCode: res.statusCode || 200,
        latencyMs,
        serviceAccount: authResult.serviceAccount,
      });
      return;
    }

    // POST /v1/embeddings
    if (method === "POST" && resource === "embeddings") {
      await handleEmbeddings(
        req,
        res,
        registry,
        credentialStore,
        auditLog,
        providerRegistry,
        rateLimiter,
        costTracker,
        env,
        authResult.serviceAccount,
      );

      const latencyMs = Date.now() - startTime;
      logRequest({
        level: "info",
        event: "request",
        timestamp: new Date().toISOString(),
        method,
        path: req.url ?? "/",
        statusCode: res.statusCode || 200,
        latencyMs,
        serviceAccount: authResult.serviceAccount,
      });
      return;
    }
  }

  // ---- 404 - Fallthrough ----
  const latencyMs = Date.now() - startTime;
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      error: {
        type: "not_found",
        code: "route_not_found",
        message: `Route not found: ${method} ${req.url}`,
      },
    }),
  );

  logRequest({
    level: "warn",
    event: "route_not_found",
    timestamp: new Date().toISOString(),
    method,
    path: req.url ?? "/",
    statusCode: 404,
    latencyMs,
    serviceAccount: authResult.serviceAccount,
  });
}

// ---------------------------------------------------------------------------
// Server factory
// ---------------------------------------------------------------------------

/**
 * Create and configure the model proxy HTTP server.
 *
 * @param configPath - Path to the model registry YAML configuration file.
 * @returns The configured HTTP server instance.
 *
 * @example
 * ```typescript
 * import { createServer } from "./server.js";
 *
 * const server = createServer("/config/model-registry.yaml");
 * server.listen(8080, () => {
 *   console.log("Model proxy listening on port 8080");
 * });
 * ```
 */
export function createServer(configPath: string): http.Server {
  // Determine environment
  const env = (process.env.FORGE_ENV ?? "dev") as Environment;

  // Create services
  const registry = new ModelRegistryService(configPath);

  // Register providers
  registerProviders();

  // Load model registry (async, but we don't block startup)
  registry.load().catch((err: Error) => {
    console.error(
      JSON.stringify({
        level: "error",
        event: "model_registry_load_failed",
        message: "Failed to load model registry",
        error: err.message,
      }),
    );
  });

  // Create HTTP server
  const server = http.createServer((req: IncomingMessage, res: ServerResponse) => {
    // Set CORS headers
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

    // Handle preflight
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    // Handle request
    handleRequest(req, res, env, registry).catch((err: Error) => {
      console.error(
        JSON.stringify({
          level: "error",
          event: "request_handler_error",
          message: "Unhandled request handler error",
          error: err.message,
        }),
      );

      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: {
              type: "internal_error",
              code: "unhandled_error",
              message: "Internal server error",
            },
          }),
        );
      }
    });
  });

  return server;
}
