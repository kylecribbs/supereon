import { query } from "@/lib/db";
import { gatewayClient } from "@/lib/gateway-client";
import { AgentClient } from "@/lib/agent-client";
import { AGENT_MODE_CONFIG, type AgentMode } from "@/lib/ai-tools";

// ── Types ──

export interface ToolResult {
  tool_call_id: string;
  role: "tool";
  content: string;
  error?: boolean;
}

export interface ToolExecutionContext {
  workspaceId: string;
  userId: string;
  workspaceSlug: string;
  agentUrl: string | null;
  agentToken?: string;
  mode?: AgentMode;
}

// ── Execution ──

/**
 * Execute a single tool call from the AI model and return the result.
 *
 * Each tool:
 *  1. Tries to execute via the workspace-agent or gateway-api
 *  2. Logs success / failure to `workspace_activity`
 *  3. Returns a structured `ToolResult` for the model to consume
 */
export async function executeToolCall(
  toolCall: { id: string; function: { name: string; arguments: string } },
  context: ToolExecutionContext,
): Promise<ToolResult> {
  const { workspaceId, userId, workspaceSlug, agentUrl, agentToken } =
    context;
  const toolName = toolCall.function.name;
  let args: Record<string, unknown>;

  try {
    args = JSON.parse(toolCall.function.arguments);
  } catch {
    return {
      tool_call_id: toolCall.id,
      role: "tool",
      content: `Error: Invalid JSON in tool arguments: ${toolCall.function.arguments}`,
      error: true,
    };
  }

  // If the agent isn't running, still allow tools that don't need it (deploy, compliance, create_crd)
  const needsAgent =
    toolName === "create_file" ||
    toolName === "edit_file" ||
    toolName === "read_file" ||
    toolName === "list_files" ||
    toolName === "delete_file" ||
    toolName === "run_command" ||
    toolName === "grep" ||
    toolName === "find_files" ||
    toolName === "git_status" ||
    toolName === "git_diff" ||
    toolName === "git_log";

  // Mode enforcement — block tools not allowed in the current mode
  if (context.mode) {
    const allowed = AGENT_MODE_CONFIG[context.mode].tools;
    if (!allowed.includes(toolName)) {
      return {
        tool_call_id: toolCall.id,
        role: "tool",
        content: `Tool "${toolName}" is not available in ${context.mode} mode. Allowed tools: ${allowed.join(", ")}`,
        error: true,
      };
    }
  }

  if (needsAgent && !agentUrl) {
    // Log the failed attempt
    await logToolExecution(
      workspaceId,
      userId,
      toolName,
      args,
      null,
      "Workspace agent is not running",
    );

    return {
      tool_call_id: toolCall.id,
      role: "tool",
      content: `Error: Workspace agent is not running. Please start this workspace first to use filesystem and command tools.`,
      error: true,
    };
  }

  // AgentClient is used below only for tools that need it (validated above)
  const agentClient = new AgentClient({
    baseUrl: agentUrl!,
    token: agentToken,
  });

  try {
    let result: string;

    switch (toolName) {
      // ── create_file ──
      case "create_file": {
        const { path, content } = args as {
          path: string;
          content: string;
        };
        await agentClient.writeFile(path, content);
        result = `File created: ${path}`;
        break;
      }

      // ── edit_file ──
      case "edit_file": {
        const { path, content, search, replace } = args as {
          path: string;
          content?: string;
          search?: string;
          replace?: string;
        };
        if (search !== undefined && replace !== undefined) {
          const current = await agentClient.readFile(path);
          const count = (
            current.match(
              new RegExp(
                search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                "g",
              ),
            ) || []
          ).length;
          const updated = current.replace(search, replace);
          await agentClient.writeFile(path, updated);
          result = `File edited: ${path} (${count} occurrence(s) replaced)`;
        } else if (content !== undefined) {
          await agentClient.writeFile(path, content);
          result = `File written: ${path}`;
        } else {
          result = `Error: edit_file requires either 'content' or both 'search' and 'replace'`;
        }
        break;
      }

      // ── read_file ──
      case "read_file": {
        const { path } = args as { path: string };
        result = await agentClient.readFile(path);
        break;
      }

      // ── list_files ──
      case "list_files": {
        const { path } = args as { path?: string };
        const files = await agentClient.listFiles(path || "/");
        result = JSON.stringify(files, null, 2);
        break;
      }

      // ── run_command ──
      case "run_command": {
        const { command, cwd, timeout } = args as {
          command: string;
          cwd?: string;
          timeout?: number;
        };
        const startTime = Date.now();
        const execResult = await agentClient.execute(
          command,
          undefined,
          cwd,
          undefined,
          (timeout || 30) * 1000,
        );
        const durationMs = Date.now() - startTime;

        result = JSON.stringify({
          command,
          cwd: cwd || "/workspace",
          exitCode: execResult.exitCode,
          stdout: execResult.stdout.slice(0, 50000),
          stderr: execResult.stderr.slice(0, 10000),
          timedOut: execResult.exitCode === 124 || execResult.exitCode === null,
          durationMs,
        }, null, 2);
        break;
      }

      // ── delete_file ──
      case "delete_file": {
        const { path } = args as { path: string };
        await agentClient.deleteFile(path);
        result = `File deleted: ${path}`;
        break;
      }

      // ── grep ──
      case "grep": {
        const grepArgs = args as { pattern: string; path?: string; include?: string; maxResults?: number };
        const grepResult = await agentClient.grepFiles(grepArgs);
        result = JSON.stringify(grepResult, null, 2);
        break;
      }

      // ── find_files ──
      case "find_files": {
        const findArgs = args as { query?: string; glob?: string; path?: string; maxResults?: number };
        const findResult = await agentClient.findFiles(findArgs);
        result = JSON.stringify(findResult, null, 2);
        break;
      }

      // ── git_status ──
      case "git_status": {
        const status = await agentClient.gitStatus();
        result = JSON.stringify(status, null, 2);
        break;
      }

      // ── git_diff ──
      case "git_diff": {
        const diffArgs = args as { file?: string; staged?: boolean };
        const diff = await agentClient.gitDiff(diffArgs);
        result = diff.truncated
          ? `${diff.summary}\n\n${diff.diff}`
          : diff.diff;
        break;
      }

      // ── git_log ──
      case "git_log": {
        const logArgs = args as { limit?: number; file?: string };
        const log = await agentClient.gitLog(logArgs);
        result = JSON.stringify(log, null, 2);
        break;
      }

      // ── deploy ──
      case "deploy": {
        const { environment, image } = args as {
          environment: string;
          image?: string;
        };
        const deployResult = await gatewayClient.deploy({
          app_name: workspaceSlug,
          environment,
          image: image || `${workspaceSlug}:latest`,
        });
        result = JSON.stringify(deployResult, null, 2);
        break;
      }

      // ── run_compliance_check ──
      case "run_compliance_check": {
        const complianceResult =
          await gatewayClient.runComplianceChecks(workspaceSlug);
        result = JSON.stringify(complianceResult, null, 2);
        break;
      }

      // ── create_crd ──
      case "create_crd": {
        const { kind, manifest } = args as {
          kind: string;
          manifest: string;
        };
        // Phase 1: log only — CRDs are not applied directly yet
        result = `CRD staged for creation: ${kind}\n\n${manifest}`;
        break;
      }

      default:
        return {
          tool_call_id: toolCall.id,
          role: "tool",
          content: `Error: Unknown tool "${toolName}"`,
          error: true,
        };
    }

    // Log successful tool execution
    await logToolExecution(workspaceId, userId, toolName, args, result);

    return {
      tool_call_id: toolCall.id,
      role: "tool",
      content: result,
    };
  } catch (err) {
    const errorMsg =
      err instanceof Error ? err.message : String(err);

    // Log failed tool execution
    await logToolExecution(workspaceId, userId, toolName, args, null, errorMsg);

    return {
      tool_call_id: toolCall.id,
      role: "tool",
      content: `Error executing ${toolName}: ${errorMsg}`,
      error: true,
    };
  }
}

// ── Activity logging ──

async function logToolExecution(
  workspaceId: string,
  userId: string,
  toolName: string,
  args: Record<string, unknown>,
  result: string | null,
  error?: string,
): Promise<void> {
  try {
    const details: Record<string, unknown> = { args };
    if (result !== null) {
      details.result =
        result.length > 2000 ? result.slice(0, 2000) + "..." : result;
    }
    if (error) {
      details.error = error;
    }

    const action = error
      ? `tool_call:${toolName}:error`
      : `tool_call:${toolName}`;

    await query(
      `INSERT INTO forge_ui.workspace_activity (workspace_id, user_id, action, details)
       VALUES ($1, $2, $3, $4::jsonb)`,
      [workspaceId, userId, action, JSON.stringify(details)],
    );
  } catch {
    // Don't let logging failures break the tool execution flow
  }
}
