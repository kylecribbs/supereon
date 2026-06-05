import { queryOne } from "@/lib/db";
import { getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { AgentClient } from "@/lib/agent-client";
import type { Workspace } from "@/types";

// ── POST /api/workspaces/[id]/terminal/exec — Execute a command in the workspace ──
//
// Proxies to the workspace agent's POST /execute endpoint.
// This avoids browser WebSocket limitations by going through the Next.js server,
// which CAN reach internal cluster service URLs.
//
// Request body:  { command: string }
// Response:      { data: { exitCode: number, stdout: string, stderr: string } }

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) return errorResponse("Unauthorized", 401);

  const { id } = await params;

  // Verify workspace exists and user has access
  const workspace = await queryOne<Workspace>(
    "SELECT * FROM forge_ui.workspaces WHERE id = $1",
    [id],
  );

  if (!workspace) {
    return errorResponse("Workspace not found", 404);
  }

  if (workspace.owner_id !== userId) {
    const member = await queryOne<{ workspace_id: string }>(
      "SELECT workspace_id FROM forge_ui.workspace_members WHERE workspace_id = $1 AND user_id = $2",
      [id, userId],
    );
    if (!member) {
      return errorResponse("Forbidden", 403);
    }
  }

  if (workspace.status !== "running") {
    return errorResponse("Workspace is not running", 400);
  }

  if (!workspace.agent_url) {
    return errorResponse("Workspace agent is not deployed", 400);
  }

  // Parse command from request body
  const body = await request.json().catch(() => null);
  if (!body || typeof body.command !== "string" || !body.command.trim()) {
    return errorResponse("'command' string field is required", 400);
  }

  // Proxy command execution to workspace agent
  const agentClient = new AgentClient({
    baseUrl: workspace.agent_url,
    token: workspace.agent_token ?? process.env.FORGE_AGENT_TOKEN,
  });

  try {
    const result = await agentClient.execute(body.command.trim());
    return jsonResponse({ data: result });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return errorResponse(`Agent execution failed: ${message}`, 502);
  }
}
