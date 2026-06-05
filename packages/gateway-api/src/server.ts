import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { authenticate, type AuthenticatedRequest } from "./middleware/auth.js";
import { requestLogger } from "./middleware/request-logger.js";
import { handleError } from "./middleware/error-handler.js";
import { setAuditPool, auditMiddleware } from "./middleware/audit.js";

import { deployHandler } from "./routes/deploy.js";
import { statusHandler } from "./routes/status.js";
import { permissionsHandler } from "./routes/permissions.js";
import { abacCheckHandler } from "./routes/abac-check.js";
import { modelsHandler } from "./routes/models.js";
import {
  requestAccessHandler,
  listAccessRequestsHandler,
  approveAccessRequestHandler,
} from "./routes/access.js";
import { promotionHandler } from "./routes/promotion.js";
import {
  complianceHandler,
  complianceStatusHandler,
  complianceControlsHandler,
  complianceDriftHandler,
  complianceRunChecksHandler,
} from "./routes/compliance.js";
import { sspHandler } from "./routes/ssp.js";
import { requestLibraryApprovalHandler } from "./routes/libraries.js";
import { healthHandler } from "./routes/health.js";
import { auditLogsHandler, auditExportHandler } from "./routes/audit.js";
import {
  listClustersHandler,
  createClusterHandler,
  getClusterHandler,
  updateClusterHandler,
  deleteClusterHandler,
  checkClusterHealthHandler,
} from "./routes/clusters.js";
import {
  listDeployTargetsHandler,
  createDeployTargetHandler,
  getDeployTargetHandler,
  deleteDeployTargetHandler,
  getNamespaceStatsHandler,
} from "./routes/clusters.js";

import { ABACEngine } from "./services/abac-engine.js";
import { DeploymentManager } from "./services/deployment-manager.js";
import { AccessManager } from "./services/access-manager.js";
import { ComplianceService } from "./services/compliance-service.js";
import { ComplianceMonitor } from "./services/compliance-monitor.js";
import { ModelService } from "./services/model-service.js";
import { SSPService } from "./services/ssp-service.js";
import { MemoryStore } from "./store/memory-store.js";
import { PgStore } from "./store/pg-store.js";
import type { Store } from "./store/types.js";

// ── Route definition ───────────────────────────────────────────

/**
 * Standard signature for all route handlers.
 *
 * Every handler receives:
 * - `req` — the incoming HTTP request with `requestId` and `claims` attached
 * - `res` — the server response
 * - `body` — the parsed JSON request body (or `null`)
 * - `deps` — the shared service dependency container
 * - `params` — URL path parameters (e.g. `{ id: "abc" }` for `/gateway/status/:id`)
 */
export type RouteHandler = (
  req: AuthenticatedRequest,
  res: ServerResponse,
  body: unknown,
  deps: GatewayDependencies,
  params: Record<string, string>,
) => void;

interface Route {
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  /** Path pattern.  `:param` segments are captured. */
  pattern: string;
  handler: RouteHandler;
  /** If true, auth is skipped for this route. */
  noAuth?: boolean;
}

/**
 * Resolves a URL path against a route pattern, capturing named parameters.
 *
 * @example
 * matchPath("/gateway/status/abc-123", "/gateway/status/:id")
 * // => { id: "abc-123" }
 */
function matchPath(
  url: string,
  pattern: string,
): Record<string, string> | null {
  const urlParts = url.split("?").shift()!.split("/").filter(Boolean);
  const patternParts = pattern.split("/").filter(Boolean);

  if (urlParts.length !== patternParts.length) return null;

  const params: Record<string, string> = {};

  for (let i = 0; i < patternParts.length; i++) {
    const pp = patternParts[i]!;
    const up = urlParts[i]!;

    if (pp.startsWith(":")) {
      params[pp.slice(1)] = decodeURIComponent(up);
    } else if (pp !== up) {
      return null;
    }
  }

  return params;
}

// ── JSON body parser ───────────────────────────────────────────

/**
 * Reads the entire request body as a UTF-8 string, then parses it as JSON.
 *
 * Returns `null` for empty bodies or when parsing fails (caller should
 * handle validation).
 */
function parseBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf-8").trim();
      if (!raw) {
        resolve(null);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve(raw); // Return raw string if not valid JSON
      }
    });
    req.on("error", () => resolve(null));
  });
}

/**
 * Writes CORS headers on every response.
 */
function setCorsHeaders(res: ServerResponse): void {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-methods", "GET, POST, PUT, DELETE, PATCH, OPTIONS");
  res.setHeader("access-control-allow-headers", "content-type, authorization");
  res.setHeader("access-control-max-age", "86400");
}

// ── Container for service dependencies ─────────────────────────

export interface GatewayDependencies {
  abacEngine: ABACEngine;
  deploymentManager: DeploymentManager;
  accessManager: AccessManager;
  complianceService: ComplianceService;
  complianceMonitor: ComplianceMonitor;
  modelService: ModelService;
  sspService: SSPService;
  store: Store;
}

/**
 * Resolve the store implementation based on environment configuration.
 *
 * - If `DATABASE_URL` is set, a {@link PgStore} is created and initialized.
 * - Otherwise a {@link MemoryStore} is returned for development.
 *
 * @returns A configured store ready for use.
 */
async function resolveStore(): Promise<Store> {
  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl) {
    const pgStore = new PgStore(databaseUrl);
    await pgStore.initialize();
    process.stdout.write(
      JSON.stringify({
        level: "info",
        message: "Using PostgreSQL store",
      }) + "\n",
    );
    return pgStore;
  }
  process.stdout.write(
    JSON.stringify({
      level: "info",
      message: "Using in-memory store (DATABASE_URL not set)",
    }) + "\n",
  );
  return new MemoryStore();
}

/**
 * Creates and returns a configured HTTP server instance.
 *
 * @param deps - Service dependencies (or auto-create defaults if omitted).
 * @returns A Node.js `http.Server` ready for `listen()`.
 */
export async function createGatewayServer(deps?: GatewayDependencies): Promise<Server> {
  const store = await resolveStore();

  // Wire up the audit logger PG pool if using PostgreSQL
  if (store instanceof PgStore) {
    const pool = (store as PgStore)["pool"];
    setAuditPool(pool);
  }

  const complianceMonitor = new ComplianceMonitor();

  const services: GatewayDependencies = deps ?? {
    abacEngine: new ABACEngine(),
    deploymentManager: new DeploymentManager(store, new ABACEngine()),
    accessManager: new AccessManager(store),
    complianceService: new ComplianceService(store),
    complianceMonitor,
    modelService: new ModelService(store),
    sspService: new SSPService(),
    store,
  };

  /**
   * Wraps a route handler function so it receives the injected service
   * dependencies rather than requiring the handler to resolve them.
   */
  const wrap =
    (fn: RouteHandler): Route["handler"] =>
    (req, res, body, _deps, params) =>
      fn(req, res, body, services, params);

  // ── Route table ────────────────────────────────────────────────

  const routes: Route[] = [
    // Health check (no auth required)
    { method: "GET", pattern: "/health", handler: wrap(healthHandler), noAuth: true },

    // Deployments
    { method: "POST", pattern: "/gateway/deploy", handler: wrap(deployHandler) },
    { method: "GET", pattern: "/gateway/status/:id", handler: wrap(statusHandler) },

    // Permissions & ABAC
    { method: "GET", pattern: "/gateway/permissions", handler: wrap(permissionsHandler) },
    { method: "POST", pattern: "/gateway/abac-check", handler: wrap(abacCheckHandler) },

    // Models
    { method: "GET", pattern: "/gateway/models", handler: wrap(modelsHandler) },

    // Access requests
    { method: "POST", pattern: "/gateway/request-access", handler: wrap(requestAccessHandler) },
    { method: "GET", pattern: "/gateway/access-requests", handler: wrap(listAccessRequestsHandler) },
    { method: "POST", pattern: "/gateway/access-requests/:id/approve", handler: wrap(approveAccessRequestHandler) },

    // Library approval
    { method: "POST", pattern: "/gateway/libraries/request-approval", handler: wrap(requestLibraryApprovalHandler) },

    // Promotion
    { method: "POST", pattern: "/gateway/promote", handler: wrap(promotionHandler) },

    // Compliance & SSP
    { method: "GET", pattern: "/gateway/compliance/:app", handler: wrap(complianceHandler) },
    { method: "GET", pattern: "/gateway/compliance/status", handler: wrap(complianceStatusHandler) },
    { method: "GET", pattern: "/gateway/compliance/controls", handler: wrap(complianceControlsHandler) },
    { method: "GET", pattern: "/gateway/compliance/drift", handler: wrap(complianceDriftHandler) },
    { method: "POST", pattern: "/gateway/compliance/run-checks", handler: wrap(complianceRunChecksHandler) },
    { method: "POST", pattern: "/gateway/ssp/generate", handler: wrap(sspHandler) },

    // Audit
    { method: "GET", pattern: "/gateway/audit/logs", handler: wrap(auditLogsHandler) },
    { method: "GET", pattern: "/gateway/audit/export", handler: wrap(auditExportHandler) },

    // Cluster Registry
    { method: "GET",    pattern: "/gateway/clusters",             handler: wrap(listClustersHandler) },
    { method: "POST",   pattern: "/gateway/clusters",             handler: wrap(createClusterHandler) },
    { method: "GET",    pattern: "/gateway/clusters/:id",         handler: wrap(getClusterHandler) },
    { method: "PUT",    pattern: "/gateway/clusters/:id",         handler: wrap(updateClusterHandler) },
    { method: "DELETE", pattern: "/gateway/clusters/:id",         handler: wrap(deleteClusterHandler) },
    { method: "POST",   pattern: "/gateway/clusters/:id/health",  handler: wrap(checkClusterHealthHandler) },

    // Deploy Targets
    { method: "GET",    pattern: "/gateway/deploy-targets",       handler: wrap(listDeployTargetsHandler) },
    { method: "POST",   pattern: "/gateway/deploy-targets",       handler: wrap(createDeployTargetHandler) },
    { method: "GET",    pattern: "/gateway/deploy-targets/:id",   handler: wrap(getDeployTargetHandler) },
    { method: "DELETE", pattern: "/gateway/deploy-targets/:id",   handler: wrap(deleteDeployTargetHandler) },

    // Namespace Stats
    { method: "GET",    pattern: "/gateway/namespace/stats",      handler: wrap(getNamespaceStatsHandler) },
  ];

  // ── Server ─────────────────────────────────────────────────────

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const startTime = process.hrtime.bigint();

    // Augment request with a unique ID
    const authenticatedReq = req as AuthenticatedRequest;
    authenticatedReq.requestId = randomUUID();

    // Set CORS headers on every response
    setCorsHeaders(res);

    // Handle CORS preflight
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      // Parse request body
      const body = await parseBody(req);

      // Route matching
      const url = req.url ?? "/";
      const method = req.method ?? "GET";

      let matched = false;

      for (const route of routes) {
        if (route.method !== method) continue;

        const params = matchPath(url, route.pattern);
        if (params === null) continue;

        matched = true;

        // Authenticate (unless the route opts out)
        if (!route.noAuth) {
          try {
            authenticatedReq.claims = await authenticate(req);
          } catch (authErr) {
            handleError(res, authErr);
            return;
          }
        } else {
          // Provide minimal anonymous claims for non-auth routes
          authenticatedReq.claims = {
            sub: "anonymous",
            email: "anonymous@forge.local",
            groups: [],
            clearance: "public",
            department: "unknown",
            mfaVerified: false,
          };
        }

        // Execute handler
        route.handler(authenticatedReq, res, body, services, params);

        // Lightweight audit logging
        try {
          const action = `${method} ${route.pattern}`;
          const resource = params["id"] ?? params["app"] ?? route.pattern;
          auditMiddleware(authenticatedReq, res, action, resource, startTime);
        } catch {
          // Audit logging should never crash the server
        }

        return;
      }

      // No route matched
      if (!matched) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { code: "NOT_FOUND", message: `Route not found: ${method} ${url}` } }));
      }
    } catch (err) {
      handleError(res, err);
    } finally {
      // Log the request
      try {
        requestLogger.log(authenticatedReq, res, startTime);
      } catch {
        // Logging should never crash the server
      }
    }
  });

  return server;
}
