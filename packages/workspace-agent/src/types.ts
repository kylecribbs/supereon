// Agent-specific types, configuration, and metadata

export interface AgentConfig {
  /** Port the agent listens on (default: 8090) */
  port: number;
  /** Path to the workspace root (default: /workspace) */
  workspacePath: string;
  /** Shared secret for authenticating with Forge UI */
  token: string | null;
  /** Allowed CORS origin (default: http://localhost:3000) */
  allowedOrigin: string;
}

export interface AgentInfo {
  name: string;
  version: string;
  pid: number;
  nodeVersion: string;
  platform: string;
  arch: string;
}

export interface FileInfo {
  name: string;
  path: string;
  type: "file" | "directory";
  size: number;
  modified: string;
}

export interface TerminalSession {
  id: string;
  pid: number;
  createdAt: Date;
  clients: Set<import("ws").default>;
}

// Re-export protocol types for convenience
export type {
  FileListRequest,
  FileListResponse,
  FileReadResponse,
  ExecuteRequest,
  ExecuteResponse,
  TerminalMessage,
  AgentHealth,
} from "./protocol.js";
