// Communication protocol between Forge UI and Workspace Agent
// Transport: HTTP REST + WebSocket for terminal

// ── HTTP Messages ──

export interface FileListRequest {
  path: string;
  recursive?: boolean;
}

export interface FileListResponse {
  files: Array<{
    name: string;
    path: string;
    type: "file" | "directory";
    size: number;
    modified: string;
  }>;
}

export interface FileReadResponse {
  path: string;
  content: string;
  encoding: string;
}

export interface ExecuteRequest {
  command: string;
  args?: string[];
  cwd?: string;
  env?: Record<string, string>;
  timeout?: number;
}

export interface ExecuteResponse {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut?: boolean;
}

// ── WebSocket Messages (terminal) ──

export interface TerminalMessage {
  type: "input" | "output" | "resize" | "close" | "error";
  data?: string;
  cols?: number;
  rows?: number;
}

// ── Agent health ──

export interface AgentHealth {
  status: "ok" | "error";
  uptime: number;
  active_terminals: number;
  workspace_path: string;
}
