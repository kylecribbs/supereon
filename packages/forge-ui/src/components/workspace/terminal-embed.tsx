"use client";

import { useEffect, useRef, useState } from "react";
import { Terminal, Loader2, AlertCircle, CheckCircle2 } from "lucide-react";
import { Terminal as XTerm } from "xterm";
import { FitAddon } from "@xterm/addon-fit";
import "xterm/css/xterm.css";

interface TerminalEmbedProps {
  workspaceId: string;
}

type StatusState = "loading" | "running" | "stopped" | "creating" | "error" | "unavailable";

export function TerminalEmbed({ workspaceId }: TerminalEmbedProps) {
  const [status, setStatus] = useState<StatusState>("loading");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [connStatus, setConnStatus] = useState<"connecting" | "connected" | "disconnected" | "error">("disconnected");

  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Fetch workspace status
  useEffect(() => {
    let cancelled = false;
    async function fetchStatus() {
      try {
        const res = await fetch(`/api/workspaces/${workspaceId}/status`);
        if (!res.ok) {
          if (res.status === 404) {
            if (!cancelled) setStatus("unavailable");
            return;
          }
          throw new Error(`Status check failed (${res.status})`);
        }
        const json = await res.json();
        if (!cancelled) {
          const data = json.data ?? json;
          const wsStatus = data.status ?? data.k8s_status ?? "unknown";
          if (wsStatus === "running") {
            setStatus("running");
          } else if (wsStatus === "creating" || wsStatus === "provisioning") {
            setStatus("creating");
          } else if (wsStatus === "stopped" || wsStatus === "stopping") {
            setStatus("stopped");
          } else if (wsStatus === "error" || wsStatus === "failed") {
            setStatus("error");
          } else {
            setStatus("stopped");
          }
        }
      } catch (err) {
        if (!cancelled) {
          setStatus("error");
          setErrorMsg(
            err instanceof Error ? err.message : "Failed to check workspace status",
          );
        }
      }
    }
    fetchStatus();
    const interval = setInterval(fetchStatus, 15_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [workspaceId]);

  // Initialize xterm.js and connect WebSocket when workspace is running
  useEffect(() => {
    if (status !== "running" || !terminalRef.current) return;

    let termDisposed = false;
    let closed = false;

    // Create terminal
    const term = new XTerm({
      cursorBlink: true,
      fontSize: 14,
      fontFamily: 'Menlo, Monaco, "Courier New", monospace',
      theme: {
        background: "#1e1e1e",
        foreground: "#d4d4d4",
        cursor: "#d4d4d4",
        selectionBackground: "#264f78",
        black: "#000000",
        red: "#cd3131",
        green: "#0dbc79",
        yellow: "#e5e510",
        blue: "#2472c8",
        magenta: "#bc3fbc",
        cyan: "#11a8cd",
        white: "#e5e5e5",
        brightBlack: "#666666",
        brightRed: "#f14c4c",
        brightGreen: "#23d18b",
        brightYellow: "#f5f543",
        brightBlue: "#3b8eea",
        brightMagenta: "#d670d6",
        brightCyan: "#29b8db",
        brightWhite: "#e5e5e5",
      },
      scrollback: 10000,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(terminalRef.current);
    fitAddon.fit();
    term.focus();

    xtermRef.current = term;
    fitAddonRef.current = fitAddon;

    // ── WebSocket connection with exponential backoff ──
    function connectWebSocket() {
      if (closed || termDisposed) return;
      setConnStatus("connecting");

      // Determine protocol: wss: for https:, ws: for http:
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/ws/terminal?workspace=${workspaceId}`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (closed || termDisposed) {
          ws.close();
          return;
        }
        reconnectAttemptRef.current = 0;
        setConnStatus("connected");
        term.writeln("\r\n\x1b[32mConnected via WebSocket\x1b[0m\r\n");
        term.focus();

        // Send initial resize
        const dims = fitAddon.proposeDimensions();
        if (dims) {
          ws.send(JSON.stringify({ type: "resize", cols: dims.cols, rows: dims.rows }));
        }
      };

      ws.onmessage = (event) => {
        if (closed || termDisposed) return;
        try {
          const msg = JSON.parse(event.data);
          switch (msg.type) {
            case "output":
              term.write(msg.data);
              break;
            case "error":
              term.writeln(`\r\n\x1b[31mError: ${msg.data}\x1b[0m\r\n`);
              break;
            case "close":
              term.writeln(`\r\n\x1b[33m${msg.data}\x1b[0m\r\n`);
              setConnStatus("disconnected");
              // Trigger reconnect after server-initiated close
              scheduleReconnect();
              break;
          }
        } catch {
          term.writeln(`\r\n\x1b[31mReceived invalid message from server\x1b[0m\r\n`);
        }
      };

      ws.onerror = () => {
        // onclose will fire after onerror, so connection handling is there
      };

      ws.onclose = () => {
        if (closed || termDisposed) return;
        setConnStatus("disconnected");
        wsRef.current = null;
        scheduleReconnect();
      };
    }

    function scheduleReconnect() {
      if (closed || termDisposed) return;
      const delay = Math.min(1000 * Math.pow(2, reconnectAttemptRef.current), 10000);
      reconnectAttemptRef.current++;
      reconnectTimerRef.current = setTimeout(connectWebSocket, delay);
    }

    connectWebSocket();

    // Auto-focus terminal when user clicks anywhere in the container
    const handleContainerClick = () => {
      term.focus();
    };
    terminalRef.current?.addEventListener("click", handleContainerClick);

    // ── Raw keydown handler (bypasses xterm's broken DOM renderer input) ──
    // xterm v5.3.0 DOM renderer doesn't process keyboard events properly.
    // We encode key events to terminal escape sequences and send directly.
    function encodeKeyEvent(e: KeyboardEvent): string | null {
      // Ctrl+key → control character (Ctrl+A → \x01, etc.)
      if (e.ctrlKey && !e.altKey && !e.metaKey) {
        const ch = e.key.toLowerCase();
        if (ch.length === 1 && ch >= "a" && ch <= "z") {
          return String.fromCharCode(ch.charCodeAt(0) - 96);
        }
        if (e.key === "\\") return "\x1c";
        if (e.key === "]") return "\x1d";
        return null;
      }
      // Alt+key → ESC + key
      if (e.altKey && e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
        return `\x1b${e.key}`;
      }
      switch (e.key) {
        case "Enter": return "\r";
        case "Backspace": return "\x7f";
        case "Tab": return "\t";
        case "Escape": return "\x1b";
        case "ArrowUp": return e.shiftKey ? "\x1b[1;2A" : "\x1b[A";
        case "ArrowDown": return e.shiftKey ? "\x1b[1;2B" : "\x1b[B";
        case "ArrowRight": return e.shiftKey ? "\x1b[1;2C" : "\x1b[C";
        case "ArrowLeft": return e.shiftKey ? "\x1b[1;2D" : "\x1b[D";
        case "Home": return "\x1b[H";
        case "End": return "\x1b[F";
        case "Delete": return "\x1b[3~";
        case "Insert": return "\x1b[2~";
        case "PageUp": return "\x1b[5~";
        case "PageDown": return "\x1b[6~";
        default:
          // Printable single character
          if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
            return e.key;
          }
          return null;
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const data = encodeKeyEvent(e);
      if (data !== null) {
        e.preventDefault();
        e.stopPropagation();
        wsRef.current?.send(JSON.stringify({ type: "input", data }));
      }
    };
    terminalRef.current?.addEventListener("keydown", handleKeyDown, true);

    // Forward terminal input via WebSocket (xterm's onData as backup)
    const dataDisposer = term.onData((data: string) => {
      wsRef.current?.send(JSON.stringify({ type: "input", data }));
    });

    // Forward terminal resize via WebSocket
    const resizeDisposer = term.onResize(({ cols, rows }) => {
      wsRef.current?.send(JSON.stringify({ type: "resize", cols, rows }));
    });

    // Handle window resize
    const handleResize = () => {
      fitAddon.fit();
    };
    window.addEventListener("resize", handleResize);

    return () => {
      termDisposed = true;
      closed = true;
      window.removeEventListener("resize", handleResize);
      terminalRef.current?.removeEventListener("click", handleContainerClick);
      terminalRef.current?.removeEventListener("keydown", handleKeyDown, true);
      dataDisposer.dispose();
      resizeDisposer.dispose();
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
      reconnectAttemptRef.current = 0;
      term.dispose();
      xtermRef.current = null;
      fitAddonRef.current = null;
    };
  }, [status, workspaceId]);

  // ── Loading state ──
  if (status === "loading") {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Checking workspace status...
          </p>
        </div>
      </div>
    );
  }

  // ── Error / Unavailable ──
  if (status === "error" || status === "unavailable") {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="flex max-w-md flex-col items-center gap-4 rounded-lg border border-border bg-card p-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-500/10">
            <AlertCircle className="h-6 w-6 text-red-400" />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-foreground">
              {status === "unavailable" ? "Workspace Not Found" : "Connection Error"}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {status === "unavailable"
                ? "This workspace does not exist or has been removed."
                : errorMsg ?? "Unable to connect to the workspace. Please try again."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ── Not running ──
  if (status !== "running") {
    const iconMap: Record<string, React.ReactNode> = {
      creating: <Loader2 className="h-6 w-6 animate-spin text-blue-400" />,
      stopped: <Terminal className="h-6 w-6 text-muted-foreground" />,
    };

    const messages: Record<string, string> = {
      creating:
        "Your workspace is being provisioned. The terminal will be available shortly.",
      stopped:
        "Workspace is not running. Start it to access the terminal.",
    };

    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="flex max-w-md flex-col items-center gap-4 rounded-lg border border-border bg-card p-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-secondary">
            {iconMap[status] ?? <Terminal className="h-6 w-6 text-muted-foreground" />}
          </div>
          <div>
            <h3 className="text-lg font-semibold text-foreground">
              {status === "creating" ? "Provisioning" : "Workspace Stopped"}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {messages[status] ?? "Workspace is not running."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ── Running: xterm.js terminal ──
  return (
    <div className="flex h-full flex-col">
      {/* Status bar */}
      <div className="flex items-center gap-2 border-b border-border bg-card px-4 py-2">
        {connStatus === "connected" ? (
          <>
            <CheckCircle2 className="h-4 w-4 text-green-400" />
            <span className="text-xs font-medium text-green-400">Connected</span>
          </>
        ) : connStatus === "connecting" ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin text-blue-400" />
            <span className="text-xs font-medium text-blue-400">Connecting...</span>
          </>
        ) : (
          <>
            <AlertCircle className="h-4 w-4 text-red-400" />
            <span className="text-xs font-medium text-red-400">Disconnected</span>
          </>
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          Connected via WebSocket
        </span>
      </div>

      {/* Terminal container — must be position:relative for xterm focus */}
      <div
        ref={terminalRef}
        className="flex-1 bg-[#1e1e1e] p-2"
        style={{ minHeight: 120, position: "relative", outline: "none" }}
        tabIndex={0}
      />
    </div>
  );
}
