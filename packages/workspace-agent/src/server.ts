#!/usr/bin/env node

import http from "node:http";
import path from "node:path";
import url from "node:url";
import { WebSocketServer } from "ws";
import { randomUUID } from "node:crypto";
import { terminalManager } from "./terminal-manager.js";
import { listFiles, readFile, writeFile, deleteFile } from "./file-ops.js";
import { grepFiles, findFiles } from "./search-ops.js";
import { gitStatus, gitDiff, gitLog } from "./git-ops.js";
import type { AgentConfig, AgentInfo } from "./types.js";
import type {
  AgentHealth,
  ExecuteRequest,
  ExecuteResponse,
  TerminalMessage,
} from "./protocol.js";

// ── Configuration ──

const config: AgentConfig = {
  port: parseInt(process.env["PORT"] ?? "8090", 10),
  workspacePath: process.env["WORKSPACE_PATH"] ?? "/workspace",
  token: process.env["FORGE_AGENT_TOKEN"] ?? null,
  allowedOrigin: process.env["FORGE_ORIGIN"] ?? "http://localhost:3000",
};

const startTime = Date.now();

const agentInfo: AgentInfo = {
  name: "@forge/workspace-agent",
  version: "0.1.0",
  pid: process.pid,
  nodeVersion: process.version,
  platform: process.platform,
  arch: process.arch,
};

// ── Auth ──

function isAuthorized(headers: http.IncomingHttpHeaders): boolean {
  if (!config.token) return true; // No token configured = no auth

  const token =
    (headers["x-forge-agent-token"] as string | undefined) ??
    (headers["authorization"] as string | undefined)?.replace(/^Bearer\s+/i, "") ??
    null;

  return token === config.token;
}

function unauthorized(res: http.ServerResponse): void {
  res.writeHead(401, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Unauthorized: invalid or missing agent token" }));
}

// ── CORS ──

function setCorsHeaders(
  res: http.ServerResponse,
  origin: string | undefined,
): void {
  if (origin && origin === config.allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Forge-Agent-Token");
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }
}

// ── JSON helpers ──

function jsonResponse(
  res: http.ServerResponse,
  status: number,
  data: unknown,
): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

function parseBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")));
    req.on("error", reject);
  });
}

// ── Execute command ──

async function executeCommand(
  execReq: ExecuteRequest,
): Promise<ExecuteResponse> {
  const { execSync } = await import("node:child_process");

  const cwd = execReq.cwd ?? config.workspacePath;
  const timeout = execReq.timeout ?? 60_000;

  // Security: ensure cwd is within workspace
  const resolvedCwd = path.resolve(cwd);
  if (!resolvedCwd.startsWith(config.workspacePath)) {
    throw new Error("Command cwd must be within the workspace");
  }

  const fullCommand = execReq.args?.length
    ? `${execReq.command} ${execReq.args.join(" ")}`
    : execReq.command;

  try {
    const stdout = execSync(fullCommand, {
      cwd: resolvedCwd,
      timeout,
      encoding: "utf-8",
      env: {
        ...process.env,
        ...execReq.env,
      },
      maxBuffer: 10 * 1024 * 1024, // 10MB
    });

    return {
      exitCode: 0,
      stdout,
      stderr: "",
      timedOut: false,
    };
  } catch (err: unknown) {
    const error = err as {
      status?: number;
      stdout?: string;
      stderr?: string;
      message?: string;
      signal?: string;
      killed?: boolean;
    };

    const timedOut = error.killed === true || error.signal === "SIGTERM";

    return {
      exitCode: error.status ?? 1,
      stdout: error.stdout ?? "",
      stderr: error.stderr ?? error.message ?? "Unknown error",
      timedOut,
    };
  }
}

// ── HTTP Server ──

const server = http.createServer(
  async (req: http.IncomingMessage, res: http.ServerResponse) => {
    // CORS
    setCorsHeaders(res, req.headers["origin"]);

    // Handle preflight
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    // Auth check for all non-health endpoints
    if (!req.url?.startsWith("/health") && !isAuthorized(req.headers)) {
      unauthorized(res);
      return;
    }

    const parsedUrl = url.parse(req.url ?? "/", true);
    const pathParts = parsedUrl.pathname?.split("/").filter(Boolean) ?? [];

    try {
      // ── GET /health ──
      if (pathParts[0] === "health" && req.method === "GET") {
        const health: AgentHealth = {
          status: "ok",
          uptime: Math.floor((Date.now() - startTime) / 1000),
          active_terminals: terminalManager.activeSessionCount,
          workspace_path: config.workspacePath,
        };
        jsonResponse(res, 200, health);
        return;
      }

      // ── GET /files ──
      if (pathParts[0] === "files" && !pathParts[1] && req.method === "GET") {
        const relativePath = parsedUrl.query["path"] as string | undefined;
        const files = await listFiles(config.workspacePath, relativePath);
        jsonResponse(res, 200, { files });
        return;
      }

      // ── GET /files/content?path=<path> ──
      if (
        pathParts[0] === "files" &&
        pathParts[1] === "content" &&
        req.method === "GET"
      ) {
        const filePath = parsedUrl.query["path"] as string | undefined;
        if (!filePath) {
          jsonResponse(res, 400, { error: "Missing 'path' query parameter" });
          return;
        }

        const resolved = path.resolve(config.workspacePath, filePath);
        if (!resolved.startsWith(config.workspacePath)) {
          jsonResponse(res, 403, { error: "Path traversal detected" });
          return;
        }

        const content = await readFile(resolved);
        jsonResponse(res, 200, {
          path: filePath,
          content,
          encoding: "utf-8",
        });
        return;
      }

      // ── PUT /files/content?path=<path> ──
      if (
        pathParts[0] === "files" &&
        pathParts[1] === "content" &&
        req.method === "PUT"
      ) {
        const filePath = parsedUrl.query["path"] as string | undefined;
        if (!filePath) {
          jsonResponse(res, 400, { error: "Missing 'path' query parameter" });
          return;
        }

        const resolved = path.resolve(config.workspacePath, filePath);
        if (!resolved.startsWith(config.workspacePath)) {
          jsonResponse(res, 403, { error: "Path traversal detected" });
          return;
        }

        const body = await parseBody(req);
        await writeFile(resolved, body);
        jsonResponse(res, 200, { path: filePath, status: "written" });
        return;
      }

      // ── DELETE /files/content?path=<path> ──
      if (
        pathParts[0] === "files" &&
        pathParts[1] === "content" &&
        req.method === "DELETE"
      ) {
        const filePath = parsedUrl.query["path"] as string | undefined;
        if (!filePath) {
          jsonResponse(res, 400, { error: "Missing 'path' query parameter" });
          return;
        }

        const resolved = path.resolve(config.workspacePath, filePath);
        if (!resolved.startsWith(config.workspacePath)) {
          jsonResponse(res, 403, { error: "Path traversal detected" });
          return;
        }

        await deleteFile(resolved);
        jsonResponse(res, 200, { path: filePath, status: "deleted" });
        return;
      }

      // ── POST /execute ──
      if (pathParts[0] === "execute" && req.method === "POST") {
        const body = await parseBody(req);
        const execReq: ExecuteRequest = JSON.parse(body);
        const result = await executeCommand(execReq);
        jsonResponse(res, 200, result);
        return;
      }

      // ── POST /search/grep ──
      if (pathParts[0] === "search" && pathParts[1] === "grep" && req.method === "POST") {
        const body = await parseBody(req);
        const params = JSON.parse(body);
        const result = grepFiles(config.workspacePath, {
          pattern: params.pattern ?? "",
          path: params.path,
          include: params.include,
          maxResults: params.maxResults,
        });
        jsonResponse(res, 200, result);
        return;
      }

      // ── POST /search/find ──
      if (pathParts[0] === "search" && pathParts[1] === "find" && req.method === "POST") {
        const body = await parseBody(req);
        const params = JSON.parse(body);
        const result = findFiles(config.workspacePath, {
          query: params.query,
          glob: params.glob,
          path: params.path,
          maxResults: params.maxResults,
        });
        jsonResponse(res, 200, result);
        return;
      }

      // ── GET /git/status ──
      if (pathParts[0] === "git" && pathParts[1] === "status" && req.method === "GET") {
        const result = gitStatus(config.workspacePath);
        jsonResponse(res, 200, result);
        return;
      }

      // ── GET /git/diff ──
      if (pathParts[0] === "git" && pathParts[1] === "diff" && req.method === "GET") {
        const file = parsedUrl.query["file"] as string | undefined;
        const staged = parsedUrl.query["staged"] === "true";

        // Validate file path doesn't escape workspace
        if (file) {
          const resolved = path.resolve(config.workspacePath, file);
          if (!resolved.startsWith(config.workspacePath)) {
            jsonResponse(res, 403, { error: "Path traversal detected" });
            return;
          }
        }

        const result = gitDiff(config.workspacePath, { file, staged });
        jsonResponse(res, 200, result);
        return;
      }

      // ── GET /git/log ──
      if (pathParts[0] === "git" && pathParts[1] === "log" && req.method === "GET") {
        const limit = parsedUrl.query["limit"]
          ? parseInt(parsedUrl.query["limit"] as string, 10)
          : undefined;
        const file = parsedUrl.query["file"] as string | undefined;

        // Validate file path doesn't escape workspace
        if (file) {
          const resolved = path.resolve(config.workspacePath, file);
          if (!resolved.startsWith(config.workspacePath)) {
            jsonResponse(res, 403, { error: "Path traversal detected" });
            return;
          }
        }

        const result = gitLog(config.workspacePath, { limit, file });
        jsonResponse(res, 200, result);
        return;
      }

      // ── 404 ──
      jsonResponse(res, 404, { error: "Not found" });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Internal server error";
      console.error("[server] Error handling request:", message);
      jsonResponse(res, 500, { error: message });
    }
  },
);

// ── WebSocket Server ──

const wss = new WebSocketServer({ server });

wss.on("connection", (ws, req) => {
  // Auth check for WebSocket connections
  if (config.token) {
    const params = url.parse(req.url ?? "/", true).query;
    const token =
      (req.headers["x-forge-agent-token"] as string | undefined) ??
      (req.headers["authorization"] as string | undefined)?.replace(/^Bearer\s+/i, "") ??
      (params["token"] as string | undefined);

    if (token !== config.token) {
      ws.close(4001, "Unauthorized");
      return;
    }
  }

  // Determine the path
  const parsedUrl = url.parse(req.url ?? "/", true);
  const pathParts = parsedUrl.pathname?.split("/").filter(Boolean) ?? [];

  // ── WS /terminal ──
  if (pathParts[0] === "terminal") {
    const sessionId = parsedUrl.query["session"] as string | undefined;

    let session = sessionId
      ? terminalManager.attachClient(sessionId, ws)
        ? sessionId
        : null
      : null;

    // If no session specified or invalid, create a new one
    if (!session) {
      const newSession = terminalManager.createSession(ws);
      session = newSession.id;

      // Send the session ID to the client
      ws.send(
        JSON.stringify({
          type: "output",
          data: `\x1b[2J\x1b[H`, // Clear screen
        }),
      );
    }

    // Listen for messages from the WebSocket client
    ws.on("message", (rawData: Buffer | string) => {
      try {
        const message: TerminalMessage = JSON.parse(rawData.toString());

        switch (message.type) {
          case "input":
            if (message.data && session) {
              terminalManager.handleInput(session, message.data);
            }
            break;

          case "resize":
            if (message.cols && message.rows && session) {
              terminalManager.handleResize(session, message.cols, message.rows);
            }
            break;

          case "close":
            if (session) {
              terminalManager.destroySession(session);
            }
            break;

          default:
            ws.send(
              JSON.stringify({
                type: "error",
                data: `Unknown message type: ${message.type}`,
              }),
            );
        }
      } catch {
        ws.send(
          JSON.stringify({
            type: "error",
            data: "Invalid message format",
          }),
        );
      }
    });

    ws.on("close", () => {
      terminalManager.detachClient(ws);
    });

    ws.on("error", () => {
      terminalManager.detachClient(ws);
    });

    return;
  }

  // Unknown WebSocket path
  ws.close(1003, "Unknown endpoint");
});

// ── Start ──

server.listen(config.port, "0.0.0.0", () => {
  console.log(`[workspace-agent] Starting...`);
  console.log(`[workspace-agent]   Name:      ${agentInfo.name}`);
  console.log(`[workspace-agent]   Version:   ${agentInfo.version}`);
  console.log(`[workspace-agent]   PID:       ${agentInfo.pid}`);
  console.log(`[workspace-agent]   Node:      ${agentInfo.nodeVersion}`);
  console.log(`[workspace-agent]   Platform:  ${agentInfo.platform}/${agentInfo.arch}`);
  console.log(`[workspace-agent]   Port:      ${config.port}`);
  console.log(`[workspace-agent]   Workspace: ${config.workspacePath}`);
  console.log(`[workspace-agent]   Auth:      ${config.token ? "enabled" : "disabled"}`);
  console.log(`[workspace-agent]   Origin:    ${config.allowedOrigin}`);
  console.log(`[workspace-agent] Server listening on http://0.0.0.0:${config.port}`);
});

// ── Graceful shutdown ──

function shutdown(signal: string): void {
  console.log(`\n[workspace-agent] Received ${signal}. Shutting down...`);

  // Destroy all terminal sessions
  for (const sessionId of terminalManager.getSessionIds()) {
    terminalManager.destroySession(sessionId);
  }

  wss.close(() => {
    server.close(() => {
      console.log("[workspace-agent] Shutdown complete");
      process.exit(0);
    });
  });

  // Force exit after 5s
  setTimeout(() => {
    console.error("[workspace-agent] Forced shutdown after timeout");
    process.exit(1);
  }, 5000);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("uncaughtException", (err) => {
  console.error("[workspace-agent] Uncaught exception:", err);
});
process.on("unhandledRejection", (reason) => {
  console.error("[workspace-agent] Unhandled rejection:", reason);
});
