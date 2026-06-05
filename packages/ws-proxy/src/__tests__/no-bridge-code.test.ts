import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("ws-proxy server.ts — no bridge code", () => {
  const serverTsPath = path.resolve(__dirname, "../../src/server.ts");
  const itWhenSourceExists = fs.existsSync(serverTsPath) ? it : it.skip;
  const source = fs.existsSync(serverTsPath)
    ? fs.readFileSync(serverTsPath, "utf-8")
    : "";

  // ── Assert absence of bridge-specific code ──

  itWhenSourceExists("does NOT contain wsBridgeSessions", () => {
    expect(source).not.toContain("wsBridgeSessions");
  });

  itWhenSourceExists("does NOT contain handleWsBridgeCreate", () => {
    expect(source).not.toContain("handleWsBridgeCreate");
  });

  itWhenSourceExists("does NOT contain handleWsBridgeSend", () => {
    expect(source).not.toContain("handleWsBridgeSend");
  });

  itWhenSourceExists("does NOT contain handleWsBridgeRecv", () => {
    expect(source).not.toContain("handleWsBridgeRecv");
  });

  itWhenSourceExists("does NOT contain /ws-bridge/ path pattern", () => {
    expect(source).not.toContain("/ws-bridge/");
  });

  itWhenSourceExists("does NOT contain 'bridge' in function/variable names (beyond false positives)", () => {
    // Check for the word "bridge" as a whole word to avoid flagging "WebSocket"
    const bridgeRegex = /\bbridge\b/i;
    const matches = source.match(bridgeRegex);
    expect(matches).toBeNull();
  });

  // ── Assert presence of expected architecture ──

  itWhenSourceExists("DOES contain handleIdeWebSocket (native WS handler)", () => {
    expect(source).toContain("handleIdeWebSocket");
  });

  itWhenSourceExists("DOES contain WebSocketServer (WS server still works)", () => {
    expect(source).toContain("WebSocketServer");
  });

  itWhenSourceExists("DOES contain native WebSocket piping logic", () => {
    // The bidirectional pipe between client and agent
    expect(source).toContain('targetWs.send(data.toString())');
    expect(source).toContain('agentWs.send(data.toString())');
  });

  itWhenSourceExists("DOES contain keepalive ping intervals", () => {
    expect(source).toContain("clientWs.ping()");
    expect(source).toContain("agentPing");
  });

  itWhenSourceExists("DOES contain pool.query for workspace lookup", () => {
    expect(source).toContain("pool.connect()");
    expect(source).toContain("SELECT id, agent_url");
  });

  itWhenSourceExists("DOES contain checkWorkspaceAccess for membership check", () => {
    expect(source).toContain("checkWorkspaceAccess");
    expect(source).toContain("workspace_members");
  });
});
