// ── Agent Client ──
// HTTP + WebSocket client for communicating with workspace-agent containers.
// Agent exposes: GET /health, GET /files, GET /files/content, PUT /files/content, POST /execute, WS /terminal

import { queryOne } from "./db";
import type { Workspace } from "@/types";

export interface AgentClientConfig {
  /** e.g. "http://workspace-agent:8090" */
  baseUrl: string;
  /** FORGE_AGENT_TOKEN — passed via X-Forge-Agent-Token header */
  token?: string;
  /** Request timeout in ms. Default 10000. */
  timeout?: number;
}

export interface FileEntry {
  name: string;
  path: string;
  type: "file" | "directory";
  size: number;
  modified: string;
}

export interface HealthResponse {
  status: string;
  uptime: number;
  active_terminals: number;
  workspace_path: string;
}

export interface ExecuteResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut?: boolean;
}

export interface GrepResult {
  file: string;
  line: number;
  content: string;
}

export interface FindResult {
  path: string;
  type: "file" | "directory";
  size: number;
}

export interface GitStatusResult {
  isRepo: boolean;
  branch: string;
  clean: boolean;
  staged: string[];
  unstaged: string[];
  untracked: string[];
  summary: string;
}

export interface GitDiffResult {
  diff: string;
  truncated: boolean;
  summary: string;
}

export interface GitLogEntry {
  hash: string;
  author: string;
  date: string;
  message: string;
}

export interface GitLogResult {
  commits: GitLogEntry[];
  total: number;
}

export class AgentClient {
  private baseUrl: string;
  private token: string | undefined;
  private timeout: number;

  constructor(config: AgentClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.token = config.token;
    this.timeout = config.timeout ?? 10000;
  }

  // ── Private helpers ──

  private headers(): Record<string, string> {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (this.token) h["X-Forge-Agent-Token"] = this.token;
    return h;
  }

  private async request<T>(
    path: string,
    options: RequestInit & { rawText?: boolean } = {},
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);

    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        ...options,
        headers: { ...this.headers(), ...(options.headers as Record<string, string> | undefined) },
        signal: controller.signal,
      });

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`Agent error (${res.status}): ${res.statusText}${body ? " — " + body.slice(0, 500) : ""}`);
      }

      if (options.rawText) return (await res.text()) as unknown as T;
      const text = await res.text();
      return text ? (JSON.parse(text) as T) : ({} as T);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        throw new Error(`Agent request timed out after ${this.timeout}ms`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  // ── Health ──

  async health(): Promise<HealthResponse> {
    return this.request<HealthResponse>("/health");
  }

  // ── File operations ──

  async listFiles(path?: string): Promise<FileEntry[]> {
    const qs = path ? `?path=${encodeURIComponent(path)}` : "";
    const data = await this.request<{ files: FileEntry[] }>(`/files${qs}`);
    return data.files ?? [];
  }

  async readFile(path: string): Promise<string> {
    const data = await this.request<{ content: string }>(
      `/files/content?path=${encodeURIComponent(path)}`,
    );
    return data.content ?? "";
  }

  async writeFile(path: string, content: string): Promise<void> {
    await this.request(`/files/content?path=${encodeURIComponent(path)}`, {
      method: "PUT",
      body: content,
    });
  }

  async deleteFile(path: string): Promise<void> {
    await this.request(`/files/content?path=${encodeURIComponent(path)}`, {
      method: "DELETE",
    });
  }

  // ── Command execution ──

  async execute(
    command: string,
    args?: string[],
    cwd?: string,
    env?: Record<string, string>,
    timeout?: number,
  ): Promise<ExecuteResult> {
    return this.request<ExecuteResult>("/execute", {
      method: "POST",
      body: JSON.stringify({ command, args, cwd, env, timeout }),
    });
  }

  // ── Search ──

  async grepFiles(params: {
    pattern: string;
    path?: string;
    include?: string;
    maxResults?: number;
  }): Promise<{ results: GrepResult[]; total: number; truncated: boolean }> {
    return this.request("/search/grep", {
      method: "POST",
      body: JSON.stringify(params),
    });
  }

  async findFiles(params: {
    query?: string;
    glob?: string;
    path?: string;
    maxResults?: number;
  }): Promise<{ results: FindResult[]; total: number; truncated: boolean }> {
    return this.request("/search/find", {
      method: "POST",
      body: JSON.stringify(params),
    });
  }

  // ── Git ──

  async gitStatus(): Promise<GitStatusResult> {
    return this.request<GitStatusResult>("/git/status");
  }

  async gitDiff(params?: { file?: string; staged?: boolean }): Promise<GitDiffResult> {
    const qs = new URLSearchParams();
    if (params?.file) qs.set("file", params.file);
    if (params?.staged) qs.set("staged", "true");
    const query = qs.toString();
    return this.request<GitDiffResult>(`/git/diff${query ? `?${query}` : ""}`);
  }

  async gitLog(params?: { limit?: number; file?: string }): Promise<GitLogResult> {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.file) qs.set("file", params.file);
    const query = qs.toString();
    return this.request<GitLogResult>(`/git/log${query ? `?${query}` : ""}`);
  }

  // ── Terminal WebSocket URL ──

  getTerminalUrl(): string {
    const wsBase = this.baseUrl.replace(/^http/, "ws");
    if (this.token) return `${wsBase}/terminal?token=${encodeURIComponent(this.token)}`;
    return `${wsBase}/terminal`;
  }
}

// ── Factory ──

/**
 * Look up a workspace's agent_url from the database and return a configured AgentClient.
 * Returns null if the agent is not running (agent_url not set).
 */
export async function getAgentClient(workspaceId: string): Promise<AgentClient | null> {
  const ws = await queryOne<Pick<Workspace, "agent_url" | "agent_token">>(
    `SELECT agent_url, agent_token FROM forge_ui.workspaces WHERE id = $1`,
    [workspaceId],
  );

  if (!ws?.agent_url) return null;

  return new AgentClient({
    baseUrl: ws.agent_url,
    token: ws.agent_token ?? process.env.FORGE_AGENT_TOKEN,
  });
}
