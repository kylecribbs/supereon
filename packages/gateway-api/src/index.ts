#!/usr/bin/env node

/**
 * @forge/gateway-api — SecureAI Forge Gateway API
 *
 * Entry point for the Forge Gateway API microservice.
 *
 * This server is a thin REST layer that provides programmatic access
 * to deployment, compliance, access control, and model registry
 * functionality for the Forge CLI and VS Code extension.
 *
 * ## Environment variables
 *
 * | Variable            | Default  | Description                                |
 * |---------------------|----------|--------------------------------------------|
 * | `PORT`              | `8080`   | HTTP listen port                           |
 * | `HOST`              | `0.0.0.0`| Bind address                               |
 * | `DATABASE_URL`      | —        | PostgreSQL connection string (production)  |
 * | `OIDC_ISSUER_URL`   | —        | OIDC issuer URL (production mode)          |
 * | `OIDC_CLIENT_ID`    | —        | OIDC client ID (production mode)           |
 * | `MODEL_REGISTRY_PATH` | `./config/model-registry.yaml` | Path to model registry YAML |
 * | `SSP_OUTPUT_DIR`    | `/tmp/forge/ssp` | Directory for generated SSP documents |
 *
 * @packageDocumentation
 */

import { createGatewayServer } from "./server.js";

const PORT = parseInt(process.env.PORT ?? "8080", 10);
const HOST = process.env.HOST ?? "0.0.0.0";

const server = await createGatewayServer();

server.listen(PORT, HOST, () => {
  process.stdout.write(
    JSON.stringify({
      level: "info",
      message: `Forge Gateway API listening on http://${HOST}:${PORT}`,
      port: PORT,
      host: HOST,
      authMode: process.env.OIDC_ISSUER_URL ?? process.env.OIDC_ISSUER ? "production" : "development",
      store: process.env.DATABASE_URL ? "postgresql" : "memory",
      pid: process.pid,
    }) + "\n",
  );
});

// ── Graceful shutdown ──────────────────────────────────────────

const shutdown = (signal: string) => {
  process.stdout.write(
    JSON.stringify({
      level: "info",
      message: `Received ${signal}, shutting down gracefully...`,
    }) + "\n",
  );
  server.close(() => {
    process.stdout.write(
      JSON.stringify({ level: "info", message: "Server closed" }) + "\n",
    );
    process.exit(0);
  });

  // Force exit after 10 seconds
  setTimeout(() => {
    process.stderr.write(
      JSON.stringify({
        level: "error",
        message: "Forced shutdown after timeout",
      }) + "\n",
    );
    process.exit(1);
  }, 10_000).unref();
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

// Prevent unhandled rejections from crashing the process silently
process.on("unhandledRejection", (reason) => {
  process.stderr.write(
    JSON.stringify({
      level: "error",
      message: "Unhandled rejection",
      reason: reason instanceof Error ? reason.message : String(reason),
    }) + "\n",
  );
});
