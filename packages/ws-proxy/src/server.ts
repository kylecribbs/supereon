#!/usr/bin/env node

import http from "node:http";
import url from "node:url";
import { WebSocketServer, WebSocket } from "ws";
import jwt from "jsonwebtoken";
import { Pool } from "pg";

// ─ Configuration ──

const PORT = parseInt(process.env["PORT"] ?? "8080", 10);
const JWT_SECRET = process.env["JWT_SECRET"] ?? "dev-secret-change-me";

const DATABASE_URL = process.env["DATABASE_URL"] ?? "postgresql://forge:forge@postgres.shared-services.svc.cluster.local:5432/forge";

// ── Database ──

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: process.env["DB_SSL"] === "true" ? { rejectUnauthorized: false } : false,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on("error", (err: any) => {
  console.error("[ws-proxy] Database pool error:", err.message);
});

// ── Types ──

interface JwtPayload {
  sub: string;  // JWT subject = user ID
  email: string;
  role: string;
}

interface WorkspaceInfo {
  id: string;
  agent_url: string | null;
  agent_token: string | null;
  ide_url: string | null;
  owner_id: string;
  slug: string;
}

// ── Auth ──

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const cookie of cookieHeader.split(";")) {
    const [name, ...rest] = cookie.trim().split("=");
    if (name && rest.length > 0) {
      cookies[name] = rest.join("=");
    }
  }
  return cookies;
}

function verifyToken(token: string): JwtPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as JwtPayload;
  } catch {
    return null;
  }
}

// ── Workspace lookup ──

async function getWorkspace(workspaceId: string): Promise<WorkspaceInfo | null> {
  const client = await pool.connect();
  try {
    const result = await client.query<WorkspaceInfo>(
      "SELECT id, agent_url, agent_token, ide_url, owner_id, slug FROM forge_ui.workspaces WHERE id = $1 AND status != 'deleted'",
      [workspaceId],
    );
    return result.rows[0] ?? null;
  } finally {
    client.release();
  }
}

async function checkWorkspaceAccess(
  workspaceId: string,
  userId: string,
): Promise<boolean> {
  const client = await pool.connect();
  try {
    // Check if owner
    const wsResult = await client.query(
      "SELECT owner_id FROM forge_ui.workspaces WHERE id = $1",
      [workspaceId],
    );
    if (wsResult.rows[0]?.owner_id === userId) return true;

    // Check if member
    const memberResult = await client.query(
      "SELECT 1 FROM forge_ui.workspace_members WHERE workspace_id = $1 AND user_id = $2",
      [workspaceId, userId],
    );
    return memberResult.rows.length > 0;
  } finally {
    client.release();
  }
}

// ── HTTP Server (health check + HTTP proxy to forge-ui) ──

const FORGE_UI_URL = process.env.FORGE_UI_URL ?? "http://forge-ui.forge-ui.svc.cluster.local:3000";

const server = http.createServer((req, res) => {
  const parsedUrl = url.parse(req.url ?? "/", true);
  const pathname = parsedUrl.pathname ?? "/";

  // CORS headers
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  // Health check
  if (pathname === "/health" || pathname === "/ws/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", timestamp: new Date().toISOString() }));
    return;
  }

  // Check if this is a WebSocket upgrade that the WSS didn't catch
  // (can happen when behind nginx ingress that proxies via HTTP)
  const upgradeHeader = req.headers["upgrade"];
  const isWsUpgrade = upgradeHeader && upgradeHeader.toLowerCase() === "websocket" && req.method === "GET";

  if (isWsUpgrade && pathname.startsWith("/ws/")) {
    console.log(`[ws-proxy] Handling WebSocket upgrade manually for ${pathname}`);
    wss.handleUpgrade(req, req.socket, Buffer.alloc(0), (ws) => {
      wss.emit("connection", ws, req);
    });
    return;
  }

  // Proxy all other HTTP requests to forge-ui
  console.log(`[ws-proxy] Proxying HTTP ${req.method} ${pathname} to ${FORGE_UI_URL}`);
  
  const proxyReq = http.request({
    hostname: new URL(FORGE_UI_URL).hostname,
    port: new URL(FORGE_UI_URL).port,
    path: req.url,
    method: req.method,
    headers: req.headers,
  }, (proxyRes) => {
    res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
    proxyRes.pipe(res);
  });
  
  proxyReq.on("error", (err: any) => {
    console.error(`[ws-proxy] HTTP proxy error:`, err.message);
    res.writeHead(502);
    res.end("Proxy error");
  });
  
  req.pipe(proxyReq);
});

// ── WebSocket Server ──

const wss = new WebSocketServer({ server });

// Debug: log upgrade events to diagnose WebSocket issues
server.on("upgrade", (req, socket, head) => {
  console.log(`[ws-proxy] HTTP upgrade event: path=${req.url} upgrade=${req.headers["upgrade"] ?? "none"}`);
});

// ── IDE WebSocket Handler ───

async function handleIdeWebSocket(
  clientWs: WebSocket,
  req: http.IncomingMessage,
  workspaceId: string,
  commitPath: string,
  parsedUrl: url.UrlWithParsedQuery,
) {
  console.log(`[ws-proxy] IDE WebSocket: workspace=${workspaceId}, path=${commitPath}`);

  // Auth
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies["forge_session"] ?? (parsedUrl.query["token"] as string | undefined);
  if (!token) { clientWs.close(4001, "Missing auth"); return; }
  const payload = verifyToken(token);
  if (!payload) { clientWs.close(4001, "Invalid token"); return; }

  // Workspace lookup
  const workspace = await getWorkspace(workspaceId);
  if (!workspace) { clientWs.close(4004, "Workspace not found"); return; }
  const hasAccess = await checkWorkspaceAccess(workspaceId, payload.sub);
  if (!hasAccess) { clientWs.close(4003, "Access denied"); return; }
  if (!workspace.ide_url) { clientWs.close(4005, "IDE not running"); return; }

  // Connect to code-server WebSocket
  // ide_url is like "http://workspace-slug.namespace:8080"
  const targetUrl = `${workspace.ide_url.replace(/^http/, "ws")}/${commitPath}`;
  console.log(`[ws-proxy] IDE connecting to: ${targetUrl}`);

  let targetWs: WebSocket;
  try {
    targetWs = new WebSocket(targetUrl);
  } catch (err: any) {
    console.error("[ws-proxy] Failed to create IDE WebSocket:", err);
    clientWs.close(1011, "Failed to connect to IDE");
    return;
  }

  await new Promise<void>((resolve, reject) => {
    const onOpen = () => { cleanup(); resolve(); };
    const onError = (err: Error) => { cleanup(); reject(err); };
    const onClose = () => { cleanup(); reject(new Error("Target closed")); };
    const cleanup = () => { targetWs.off("open", onOpen); targetWs.off("error", onError); targetWs.off("close", onClose); };
    targetWs.on("open", onOpen);
    targetWs.on("error", onError);
    targetWs.on("close", onClose);
    setTimeout(() => { cleanup(); reject(new Error("Timeout")); }, 10000);
  });

  console.log(`[ws-proxy] IDE connected for workspace ${workspaceId}`);

  // Pipe bidirectional
  clientWs.on("message", (data: any) => { if (targetWs.readyState === WebSocket.OPEN) targetWs.send(data.toString()); });
  targetWs.on("message", (data: any) => { if (clientWs.readyState === WebSocket.OPEN) clientWs.send(data.toString()); });

  // Keepalive
  const clientPing = setInterval(() => { if (clientWs.readyState === WebSocket.OPEN) clientWs.ping(); }, 30_000);
  const targetPing = setInterval(() => { if (targetWs.readyState === WebSocket.OPEN) targetWs.ping(); }, 30_000);

  clientWs.on("close", () => { clearInterval(clientPing); clearInterval(targetPing); if (targetWs.readyState === WebSocket.OPEN) targetWs.close(); });
  targetWs.on("close", () => { clearInterval(clientPing); clearInterval(targetPing); if (clientWs.readyState === WebSocket.OPEN) clientWs.close(1000, "IDE disconnected"); });
  clientWs.on("error", (err: any) => console.error(`[ws-proxy] IDE client error:`, err.message));
  targetWs.on("error", (err: any) => { console.error(`[ws-proxy] IDE target error:`, err.message); if (clientWs.readyState === WebSocket.OPEN) clientWs.close(1011, "IDE connection error"); });
}

// ── Terminal WebSocket Handler ──

wss.on("connection", async (clientWs: WebSocket, req: http.IncomingMessage) => {
  const parsedUrl = url.parse(req.url ?? "/", true);
  const pathname = parsedUrl.pathname ?? "/";
  
  // Check if this is an IDE WebSocket connection
  // Pattern: /api/workspaces/<id>/ide/<commit>/ws
  const ideWsMatch = pathname.match(/^\/api\/workspaces\/([^/]+)\/ide\/([^/]+)\/ws$/);
  if (ideWsMatch) {
    const workspaceId = ideWsMatch[1];
    const commit = ideWsMatch[2];
    const wsPath = `${commit}/ws${parsedUrl.search ?? ""}`;
    return handleIdeWebSocket(clientWs, req, workspaceId, wsPath, parsedUrl);
  }
  
  // Also support simplified path: /ws/ide/<workspaceId>/<commit>
  const ideWsMatch2 = pathname.match(/^\/ws\/ide\/([^/]+)\/(.+)$/);
  if (ideWsMatch2) {
    const workspaceId = ideWsMatch2[1];
    const commitPath = ideWsMatch2[2];
    return handleIdeWebSocket(clientWs, req, workspaceId, commitPath, parsedUrl);
  }
  
  // Terminal WebSocket connection (existing logic)
  const workspaceId = parsedUrl.query["workspace"] as string | undefined;
  const sessionId = parsedUrl.query["session"] as string | undefined;

  console.log(`[ws-proxy] Connection attempt: workspace=${workspaceId}, session=${sessionId}`);

  // ── Auth ──
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies["forge_session"] ?? (parsedUrl.query["token"] as string | undefined);

  if (!token) {
    clientWs.close(4001, "Missing authentication token");
    return;
  }

  const payload = verifyToken(token);
  if (!payload) {
    clientWs.close(4001, "Invalid authentication token");
    return;
  }

  // ── Validate workspace ──
  if (!workspaceId) {
    clientWs.close(4002, "Missing workspace ID");
    return;
  }

  const workspace = await getWorkspace(workspaceId);
  if (!workspace) {
    clientWs.close(4004, "Workspace not found");
    return;
  }

  const hasAccess = await checkWorkspaceAccess(workspaceId, payload.sub);
  if (!hasAccess) {
    clientWs.close(4003, "Access denied");
    return;
  }

  if (!workspace.agent_url) {
    clientWs.close(4005, "Workspace agent not running");
    return;
  }

  // ── Connect to workspace agent ──
  const agentWsUrl = workspace.agent_url.replace(/^http/, "ws") + "/terminal";
  const agentToken = workspace.agent_token ?? "";

  console.log(`[ws-proxy] Connecting to agent: ${agentWsUrl}`);

  let agentWs: WebSocket;
  try {
    agentWs = new WebSocket(agentWsUrl, {
      headers: {
        "X-Forge-Agent-Token": agentToken,
      },
    });
  } catch (err: any) {
    console.error("[ws-proxy] Failed to create agent WebSocket:", err);
    clientWs.close(1011, "Failed to connect to workspace agent");
    return;
  }

  // Wait for agent connection
  await new Promise<void>((resolve, reject) => {
    const onOpen = () => {
      cleanup();
      resolve();
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const onClose = () => {
      cleanup();
      reject(new Error("Agent connection closed"));
    };

    const cleanup = () => {
      agentWs.off("open", onOpen);
      agentWs.off("error", onError);
      agentWs.off("close", onClose);
    };

    agentWs.on("open", onOpen);
    agentWs.on("error", onError);
    agentWs.on("close", onClose);

    // Timeout after 10s
    setTimeout(() => {
      cleanup();
      reject(new Error("Agent connection timeout"));
    }, 10000);
  });

  console.log(`[ws-proxy] Agent connected for workspace ${workspaceId}`);

  // ── Pipe: Client → Agent ──
  clientWs.on("message", (data: Buffer | string) => {
    if (agentWs.readyState === WebSocket.OPEN) {
      agentWs.send(data.toString());
    }
  });

  // ── Pipe: Agent → Client ──
  agentWs.on("message", (data: Buffer | string) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(data.toString());
    }
  });

  // ── Keepalive: send ping every 30s to prevent idle disconnect ──
  const clientPing = setInterval(() => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.ping();
    }
  }, 30_000);
  const agentPing = setInterval(() => {
    if (agentWs.readyState === WebSocket.OPEN) {
      agentWs.ping();
    }
  }, 30_000);

  // ── Handle closes ──
  clientWs.on("close", (code: number, reason: Buffer) => {
    console.log(`[ws-proxy] Client disconnected for workspace ${workspaceId} code=${code} reason=${reason.toString()}`);
    clearInterval(clientPing);
    clearInterval(agentPing);
    if (agentWs.readyState === WebSocket.OPEN) {
      agentWs.close();
    }
  });

  agentWs.on("close", () => {
    console.log(`[ws-proxy] Agent disconnected for workspace ${workspaceId}`);
    clearInterval(clientPing);
    clearInterval(agentPing);
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.close(1000, "Agent disconnected");
    }
  });

  // ── Handle errors ──
  clientWs.on("error", (err: any) => {
    console.error(`[ws-proxy] Client error for workspace ${workspaceId}:`, err.message);
  });

  agentWs.on("error", (err: any) => {
    console.error(`[ws-proxy] Agent error for workspace ${workspaceId}:`, err.message);
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.close(1011, "Agent connection error");
    }
  });
});

// ── Start ──

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[ws-proxy] WebSocket proxy listening on ws://0.0.0.0:${PORT}`);
  console.log(`[ws-proxy] Health check: http://0.0.0.0:${PORT}/health`);
  console.log(`[ws-proxy] Database: ${DATABASE_URL.replace(/:\/\/[^:]+:[^@]+@/, "://***:***@")}`);
});

// ── Graceful shutdown ──

function shutdown(signal: string): void {
  console.log(`\n[ws-proxy] Received ${signal}. Shutting down...`);

  wss.close(() => {
    server.close(() => {
      pool.end().then(() => {
        console.log("[ws-proxy] Shutdown complete");
        process.exit(0);
      });
    });
  });

  setTimeout(() => {
    console.error("[ws-proxy] Forced shutdown after timeout");
    process.exit(1);
  }, 5000);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
