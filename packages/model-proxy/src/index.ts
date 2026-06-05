/**
 * @forge/model-proxy — SecureAI Forge Model Proxy
 *
 * In-cluster AI model access gateway that provides a single OpenAI-compatible
 * endpoint for all AI model providers. Routes requests to the appropriate
 * provider (OpenAI, Anthropic, Ollama, AWS Bedrock), applies security
 * guardrails, tracks costs, and logs all access for audit compliance.
 *
 * ## Usage
 *
 * ```bash
 * # Start the server
 * MODEL_REGISTRY_PATH=/config/model-registry.yaml FORGE_ENV=production node dist/index.js
 * ```
 *
 * ## Endpoints
 *
 * - `GET /health` — Health check (liveness/readiness probe)
 * - `GET /v1/models` — List available models
 * - `GET /v1/models/:model` — Get model details
 * - `POST /v1/chat/completions` — Chat completion (OpenAI-compatible)
 * - `POST /v1/embeddings` — Text embeddings (OpenAI-compatible)
 *
 * @packageDocumentation
 * @module index
 */

import { createServer, getCostTracker, getAuditLog } from "./server.js";
import { closePool } from "./services/database.js";

/** Port to listen on (default: 8080). */
const PORT = parseInt(process.env.PORT || "8080", 10);

/** Path to the model registry YAML configuration file. */
const CONFIG_PATH = process.env.MODEL_REGISTRY_PATH || "/config/model-registry.yaml";

/**
 * Start the model proxy server.
 *
 * Creates the server, loads the model registry, and begins accepting
 * requests on the configured port.
 */
const server = createServer(CONFIG_PATH);

server.listen(PORT, () => {
  console.log(
    JSON.stringify({
      level: "info",
      event: "server_started",
      message: "Model proxy started",
      port: PORT,
      env: process.env.FORGE_ENV || "dev",
    }),
  );
});

// ---- Graceful shutdown ----

/**
 * Shut down the server gracefully, draining active connections
 * and flushing pending data to PostgreSQL.
 *
 * @param signal - The signal triggering shutdown.
 */
async function shutdown(signal: string): Promise<void> {
  console.log(
    JSON.stringify({
      level: "info",
      event: "shutdown",
      message: `Received ${signal}, shutting down gracefully...`,
    }),
  );

  // Flush cost tracker data
  try {
    await getCostTracker().shutdown();
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "shutdown_cost_tracker_failed",
        message: "Failed to flush cost tracker",
        error: (err as Error).message,
      }),
    );
  }

  // Flush audit log entries
  try {
    await getAuditLog().shutdown();
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "shutdown_audit_log_failed",
        message: "Failed to flush audit log",
        error: (err as Error).message,
      }),
    );
  }

  // Close database pool
  try {
    await closePool();
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "shutdown_db_pool_failed",
        message: "Failed to close database pool",
        error: (err as Error).message,
      }),
    );
  }

  server.close(() => {
    console.log(
      JSON.stringify({
        level: "info",
        event: "shutdown_complete",
        message: "Server shut down",
      }),
    );
    process.exit(0);
  });

  // Force shutdown after 10 seconds
  setTimeout(() => {
    console.error(
      JSON.stringify({
        level: "error",
        event: "shutdown_forced",
        message: "Forced shutdown after timeout",
      }),
    );
    process.exit(1);
  }, 10_000);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

// Handle uncaught errors
process.on("uncaughtException", (err: Error) => {
  console.error(
    JSON.stringify({
      level: "error",
      event: "uncaught_exception",
      message: err.message,
      stack: err.stack,
    }),
  );
  shutdown("uncaughtException");
});

process.on("unhandledRejection", (reason: unknown) => {
  console.error(
    JSON.stringify({
      level: "error",
      event: "unhandled_rejection",
      message: String(reason),
    }),
  );
});
