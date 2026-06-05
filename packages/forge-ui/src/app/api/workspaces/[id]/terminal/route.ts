import { queryOne } from "@/lib/db";
import { getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { AgentClient } from "@/lib/agent-client";
import type { Workspace } from "@/types";

// ── GET /api/workspaces/[id]/terminal — Get WebSocket URL for workspace terminal ──
//
// Next.js API routes don't natively support WebSocket upgrade. Instead, this
// endpoint returns the agent's terminal WebSocket URL. The frontend connects
// directly to the agent's WebSocket endpoint.
//
// Response:
//   { url: "ws://host:port/terminal?token=xxx", session: "..." }

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) return errorResponse("Unauthorized", 401);

  const { id } = await params;

  const workspace = await queryOne<Workspace>(
    "SELECT * FROM forge_ui.workspaces WHERE id = $1",
    [id],
  );

  if (!workspace) {
    return errorResponse("Workspace not found", 404);
  }

  // Verify access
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

  // Build the terminal WebSocket URL
  const agentClient = new AgentClient({
    baseUrl: workspace.agent_url,
    token: process.env.FORGE_AGENT_TOKEN,
  });

  const url = agentClient.getTerminalUrl();

  return jsonResponse({ data: { url } });
}
