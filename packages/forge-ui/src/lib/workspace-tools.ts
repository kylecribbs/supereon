/**
 * Workspace Tools — AI SDK tool definitions that execute against the workspace
 * agent running inside the workspace container.
 *
 * The workspace agent exposes:
 *   GET  /files                    — list files
 *   GET  /files/content?path=...   — read file
 *   PUT  /files/content?path=...   — write file (body = content)
 *   DELETE /files/content?path=... — delete file
 *   POST /execute                  — run command { command, args?, cwd?, timeout? }
 *
 * Auth: Authorization: Bearer <token>
 */

import { tool } from "ai";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Workspace agent HTTP client
// ---------------------------------------------------------------------------

interface WorkspaceAgentConfig {
  /** Base URL of the workspace agent (e.g. http://workspace-foo.ns.svc.cluster.local:8090) */
  agentUrl: string;
  /** Bearer token for the workspace agent */
  agentToken: string;
}

async function agentFetch(
  config: WorkspaceAgentConfig,
  method: string,
  path: string,
  body?: string | object,
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.agentToken}`,
  };

  let rawBody: string | undefined;
  if (body !== undefined) {
    if (typeof body === "string") {
      rawBody = body;
      headers["Content-Type"] = "text/plain";
    } else {
      rawBody = JSON.stringify(body);
      headers["Content-Type"] = "application/json";
    }
  }

  const res = await fetch(`${config.agentUrl}${path}`, {
    method,
    headers,
    body: rawBody,
  });

  const text = await res.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }

  return { ok: res.ok, status: res.status, data };
}

// ---------------------------------------------------------------------------
// Tool definitions
// ---------------------------------------------------------------------------

/**
 * Create a set of workspace tools bound to a specific workspace agent.
 */
export function createWorkspaceTools(config: WorkspaceAgentConfig) {
  return {
    create_file: tool({
      description:
        "Create or overwrite a file in the workspace. Use this to write code, configs, or any text content.",
      parameters: z.object({
        path: z
          .string()
          .describe("File path relative to workspace root (e.g. 'src/app.ts')"),
        content: z.string().describe("The full content to write to the file"),
      }),
      execute: async ({ path: filePath, content }) => {
        const result = await agentFetch(
          config,
          "PUT",
          `/files/content?path=${encodeURIComponent(filePath)}`,
          content,
        );
        if (!result.ok) {
          return { success: false, error: `Failed to write file: ${JSON.stringify(result.data)}` };
        }
        return { success: true, path: filePath, message: `File created: ${filePath}` };
      },
    }),

    read_file: tool({
      description:
        "Read the contents of a file in the workspace. Returns the file content as a string.",
      parameters: z.object({
        path: z
          .string()
          .describe("File path relative to workspace root (e.g. 'src/app.ts')"),
      }),
      execute: async ({ path: filePath }) => {
        const result = await agentFetch(
          config,
          "GET",
          `/files/content?path=${encodeURIComponent(filePath)}`,
        );
        if (!result.ok) {
          return { success: false, error: `Failed to read file: ${JSON.stringify(result.data)}` };
        }
        const data = result.data as { content?: string; path?: string };
        return { success: true, path: data.path ?? filePath, content: data.content ?? "" };
      },
    }),

    list_files: tool({
      description:
        "List files and directories in the workspace. Returns an array of file/directory names with types.",
      parameters: z.object({
        path: z
          .string()
          .optional()
          .describe("Directory path relative to workspace root (default: root '/')"),
      }),
      execute: async ({ path: dirPath }) => {
        const query = dirPath ? `?path=${encodeURIComponent(dirPath)}` : "";
        const result = await agentFetch(config, "GET", `/files${query}`);
        if (!result.ok) {
          return { success: false, error: `Failed to list files: ${JSON.stringify(result.data)}` };
        }
        return result.data;
      },
    }),

    delete_file: tool({
      description: "Delete a file from the workspace.",
      parameters: z.object({
        path: z
          .string()
          .describe("File path relative to workspace root"),
      }),
      execute: async ({ path: filePath }) => {
        const result = await agentFetch(
          config,
          "DELETE",
          `/files/content?path=${encodeURIComponent(filePath)}`,
        );
        if (!result.ok) {
          return { success: false, error: `Failed to delete file: ${JSON.stringify(result.data)}` };
        }
        return { success: true, path: filePath, message: `File deleted: ${filePath}` };
      },
    }),

    run_command: tool({
      description:
        "Execute a shell command in the workspace. Use this to run builds, tests, install packages, git operations, or any terminal command. Commands run in the workspace root directory by default.",
      parameters: z.object({
        command: z.string().describe("The shell command to execute (e.g. 'ls -la', 'npm test', 'git status')"),
        cwd: z
          .string()
          .optional()
          .describe("Working directory (default: workspace root)"),
        timeout: z
          .number()
          .optional()
          .describe("Timeout in seconds (default: 60)"),
      }),
      execute: async ({ command, cwd, timeout }) => {
        const body: Record<string, unknown> = { command };
        if (cwd) body.cwd = cwd;
        if (timeout) body.timeout = timeout * 1000;

        const result = await agentFetch(config, "POST", "/execute", body);
        if (!result.ok) {
          return { success: false, error: `Command failed: ${JSON.stringify(result.data)}` };
        }
        const data = result.data as {
          exitCode?: number;
          stdout?: string;
          stderr?: string;
        };
        return {
          success: data.exitCode === 0,
          exitCode: data.exitCode ?? 1,
          stdout: (data.stdout ?? "").slice(0, 50000), // Cap output size
          stderr: (data.stderr ?? "").slice(0, 10000),
        };
      },
    }),
  };
}
