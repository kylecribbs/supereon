import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import type WebSocket from "ws";
import type { TerminalMessage } from "./protocol.js";
import type { TerminalSession } from "./types.js";

// Create a require function for CJS modules (node-pty is CJS)
const require = createRequire(import.meta.url);

// ── Types ──

interface PtyProcess {
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(): void;
  on(event: string, listener: (...args: any[]) => void): void;
  readonly pid: number;
}

// ── Terminal Manager ──

class TerminalManager extends EventEmitter {
  private sessions: Map<string, TerminalSession> = new Map();
  private ptyAvailable: boolean | null = null;

  constructor() {
    super();
  }

  /**
   * Check if node-pty is available.
   */
  private isPtyAvailable(): boolean {
    if (this.ptyAvailable !== null) return this.ptyAvailable;

    try {
      require("node-pty");
      this.ptyAvailable = true;
    } catch {
      this.ptyAvailable = false;
      console.warn(
        "[terminal-manager] node-pty not available, falling back to child_process.spawn",
      );
    }

    return this.ptyAvailable;
  }

  /**
   * Create a new terminal session.
   * Uses node-pty if available, otherwise falls back to child_process.spawn.
   */
  createSession(ws: WebSocket): TerminalSession {
    const id = randomUUID();
    const session: TerminalSession = {
      id,
      pid: 0,
      createdAt: new Date(),
      clients: new Set([ws]),
    };

    const pty = this.isPtyAvailable()
      ? this.spawnNodePty(session)
      : this.spawnFallback(session);

    // Forward PTY output to all connected clients
    pty.on("data", (data: string) => {
      const message: TerminalMessage = {
        type: "output",
        data,
      };
      this.broadcast(session, JSON.stringify(message));
    });

    pty.on("exit", (code: number | null) => {
      const message: TerminalMessage = {
        type: "close",
        data: `Process exited with code ${code ?? "unknown"}`,
      };
      this.broadcast(session, JSON.stringify(message));
      this.destroySession(id);
    });

    // Store the pty reference on the session
    (session as unknown as Record<string, unknown>).__pty = pty;
    session.pid = pty.pid;

    this.sessions.set(id, session);
    this.emit("session:created", id);
    return session;
  }

  /**
   * Spawn a PTY via node-pty (full terminal emulation).
   */
  private spawnNodePty(session: TerminalSession): PtyProcess {
    const pty = require("node-pty") as {
      spawn: (
        file: string,
        args: string[],
        options: {
          name?: string;
          cols?: number;
          rows?: number;
          cwd?: string;
          env?: Record<string, string | undefined>;
        },
      ) => {
        write: (data: string) => void;
        resize: (cols: number, rows: number) => void;
        kill: () => void;
        on: (event: string, listener: (...args: unknown[]) => void) => void;
        pid: number;
      };
    };

    const shell = process.env["SHELL"] || "/bin/bash";
    const term = pty.spawn(shell, [], {
      name: "xterm-256color",
      cols: 80,
      rows: 24,
      cwd: process.env["WORKSPACE_PATH"] || "/workspace",
      env: {
        ...process.env,
        TERM: "xterm-256color",
        FORGE_WORKSPACE: "1",
      },
    });

    return {
      write(data: string) {
        term.write(data);
      },
      resize(cols: number, rows: number) {
        term.resize(cols, rows);
      },
      kill() {
        try {
          term.kill();
        } catch {
          // Process may already be dead
        }
      },
      on(event: string, listener: (...args: unknown[]) => void) {
        term.on(event as never, listener as never);
      },
      get pid() {
        return term.pid;
      },
    };
  }

  /**
   * Fallback terminal using child_process.spawn.
   * Limited: no real PTY, no resize support, but functional.
   */
  private spawnFallback(session: TerminalSession): PtyProcess {
    const shell = process.env["SHELL"] || "/bin/bash";
    const cwd = process.env["WORKSPACE_PATH"] || "/workspace";

    const child = spawn(shell, [], {
      cwd,
      env: {
        ...process.env,
        TERM: "xterm-256color",
        FORGE_TERMINAL_FALLBACK: "1",
      },
      stdio: ["pipe", "pipe", "pipe"],
    });

    const dataListeners: Array<(data: string) => void> = [];
    const exitListeners: Array<(code: number | null) => void> = [];
    let exited = false;

    if (child.stdout) {
      child.stdout.on("data", (data: Buffer) => {
        const str = data.toString("utf-8");
        for (const listener of dataListeners) {
          listener(str);
        }
      });
    }

    if (child.stderr) {
      child.stderr.on("data", (data: Buffer) => {
        const str = data.toString("utf-8");
        for (const listener of dataListeners) {
          listener(str);
        }
      });
    }

    child.on("exit", (code: number | null) => {
      exited = true;
      for (const listener of exitListeners) {
        listener(code);
      }
    });

    return {
      write(data: string) {
        if (child.stdin && !child.stdin.destroyed) {
          child.stdin.write(data);
        }
      },
      resize(_cols: number, _rows: number) {
        // No-op in fallback mode — no true PTY resize support
      },
      kill() {
        child.kill("SIGTERM");
        setTimeout(() => {
          if (!exited) child.kill("SIGKILL");
        }, 5000);
      },
      on(event: string, listener: (...args: unknown[]) => void) {
        if (event === "data") {
          dataListeners.push(listener as (data: string) => void);
        } else if (event === "exit") {
          exitListeners.push(listener as (code: number | null) => void);
        }
      },
      get pid() {
        return child.pid ?? 0;
      },
    };
  }

  /**
   * Send a message to all WebSocket clients in a session.
   */
  private broadcast(session: TerminalSession, message: string): void {
    for (const client of session.clients) {
      try {
        client.send(message);
      } catch {
        // Client disconnected — will be cleaned up
        session.clients.delete(client);
      }
    }
  }

  /**
   * Handle input from a WebSocket client for a given session.
   */
  handleInput(sessionId: string, data: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    const pty = (session as unknown as Record<string, unknown>).__pty as PtyProcess | undefined;
    if (pty) {
      pty.write(data);
    }
  }

  /**
   * Handle resize event for a given session.
   */
  handleResize(sessionId: string, cols: number, rows: number): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    const pty = (session as unknown as Record<string, unknown>).__pty as PtyProcess | undefined;
    if (pty) {
      pty.resize(cols, rows);
    }
  }

  /**
   * Register a WebSocket client for an existing session.
   */
  attachClient(sessionId: string, ws: WebSocket): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;

    session.clients.add(ws);
    return true;
  }

  /**
   * Remove a client from its session.
   * If no more clients remain, the session is destroyed.
   */
  detachClient(ws: WebSocket): void {
    for (const session of this.sessions.values()) {
      if (session.clients.has(ws)) {
        session.clients.delete(ws);
        if (session.clients.size === 0) {
          this.destroySession(session.id);
        }
        break;
      }
    }
  }

  /**
   * Destroy a terminal session and clean up resources.
   */
  destroySession(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    const pty = (session as unknown as Record<string, unknown>).__pty as PtyProcess | undefined;
    if (pty) {
      try {
        pty.kill();
      } catch {
        // Process may already be dead
      }
    }

    // Close all WebSocket connections
    for (const client of session.clients) {
      try {
        client.close(1000, "Session ended");
      } catch {
        // Already closed
      }
    }

    this.sessions.delete(sessionId);
    this.emit("session:destroyed", sessionId);
  }

  /**
   * Get the count of active terminal sessions.
   */
  get activeSessionCount(): number {
    return this.sessions.size;
  }

  /**
   * Get all active session IDs.
   */
  getSessionIds(): string[] {
    return Array.from(this.sessions.keys());
  }
}

// Singleton instance
export const terminalManager = new TerminalManager();
