import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("terminal-embed.tsx — WebSocket architecture", () => {
  const sourcePath = path.resolve(
    __dirname,
    "../../src/components/workspace/terminal-embed.tsx",
  );

  const itWhenSourceExists = fs.existsSync(sourcePath) ? it : it.skip;
  const source = fs.existsSync(sourcePath)
    ? fs.readFileSync(sourcePath, "utf-8")
    : "";

  // ── Positive assertions: what SHOULD be present ──

  itWhenSourceExists("uses native new WebSocket()", () => {
    // The component should create WebSocket connections using the native browser API
    expect(source).toContain("new WebSocket");
  });

  itWhenSourceExists("connects to /ws/terminal?workspace= endpoint", () => {
    // The terminal connects to the ws-proxy terminal endpoint
    expect(source).toContain("/ws/terminal?workspace=");
  });

  itWhenSourceExists("constructs WebSocket URL using window.location.protocol and host", () => {
    // The URL is built from the current page protocol/host, not a hardcoded URL.
    // The source uses template literal: `${protocol}//${window.location.host}/ws/terminal...`
    // where protocol is either "ws:" or "wss:" so "ws://" is not a literal string.
    expect(source).toContain("window.location.protocol");
    expect(source).toContain("window.location.host");
    // "ws:" appears as the fallback protocol in the ternary expression
    expect(source).toContain('"ws:"');
    expect(source).toContain('"wss:"');
  });

  itWhenSourceExists("has exponential backoff reconnect logic", () => {
    expect(source).toContain("scheduleReconnect");
    expect(source).toContain("reconnectAttemptRef");
    expect(source).toContain("Math.min");
    expect(source).toContain("Math.pow");
  });

  itWhenSourceExists("sends input and resize messages via WebSocket", () => {
    expect(source).toContain('"input"');
    expect(source).toContain('"resize"');
    expect(source).toContain("wsRef.current?.send");
  });

  itWhenSourceExists("handles onopen, onmessage, onerror, onclose events", () => {
    expect(source).toContain("ws.onopen");
    expect(source).toContain("ws.onmessage");
    expect(source).toContain("ws.onerror");
    expect(source).toContain("ws.onclose");
  });

  // ── Negative assertions: what should NOT be present ──

  itWhenSourceExists("does NOT contain /terminal/create", () => {
    // Old REST-style terminal endpoints should not be used
    expect(source).not.toContain("/terminal/create");
  });

  itWhenSourceExists("does NOT contain /terminal/input", () => {
    // Input should be sent via WebSocket, not REST
    expect(source).not.toContain("/terminal/input");
  });

  itWhenSourceExists("does NOT contain /terminal/output", () => {
    // Output should come via WebSocket, not polling
    expect(source).not.toContain("/terminal/output");
  });

  itWhenSourceExists("does NOT contain setInterval for polling", () => {
    // The terminal should NOT use setInterval as a polling mechanism.
    // The only setInterval should be for the status check (not terminal data).
    // We verify there's no setInterval for actual terminal I/O polling.
    // (The component does use setInterval for workspace status, which is fine.)
    const setIntervalLines = source
      .split("\n")
      .filter((line) => line.includes("setInterval"));
    // All setInterval calls must NOT involve terminal data polling
    for (const line of setIntervalLines) {
      expect(line).not.toMatch(/terminal/i);
      expect(line).not.toMatch(/poll/i);
    }
  });

  itWhenSourceExists("does NOT contain XMLHttpRequest for terminal communication", () => {
    expect(source).not.toContain("XMLHttpRequest");
    expect(source).not.toContain("xhr");
  });

  itWhenSourceExists("does NOT contain fetch() calls for terminal data", () => {
    // The component may use fetch for workspace status check, but NOT for terminal I/O
    const fetchLines = source
      .split("\n")
      .filter(
        (line) =>
          line.includes("fetch(") || line.includes("fetch ("),
      );
    for (const line of fetchLines) {
      expect(line).toContain("/status");
      expect(line).not.toMatch(/terminal/i);
    }
  });

  itWhenSourceExists("does NOT contain bridge-related patterns", () => {
    expect(source).not.toContain("ws-bridge");
    expect(source).not.toContain("ws-override");
    expect(source).not.toContain("wsBridge");
  });
});
