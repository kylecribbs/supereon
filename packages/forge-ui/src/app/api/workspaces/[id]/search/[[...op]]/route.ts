import { NextRequest } from "next/server";
import { queryOne } from "@/lib/db";
import { getCurrentUserId, errorResponse, jsonResponse } from "@/lib/api-helpers";

/**
 * Search API for workspace IDE.
 * Proxies file searches to the workspace agent.
 *
 * POST /api/workspaces/[id]/search/find   - { query?, glob?, path?, maxResults? }
 * POST /api/workspaces/[id]/search/grep   - { pattern, path?, include?, maxResults? }
 */

async function getWorkspace(id: string, userId: string) {
  const workspace = await queryOne<{
    id: string;
    owner_id: string;
    agent_url: string | null;
    agent_token: string | null;
  }>(
    "SELECT id, owner_id, agent_url, agent_token FROM forge_ui.workspaces WHERE id = $1",
    [id],
  );
  if (!workspace) return { error: "Workspace not found", status: 404 };
  if (workspace.owner_id !== userId) {
    const member = await queryOne<{ workspace_id: string }>(
      "SELECT workspace_id FROM forge_ui.workspace_members WHERE workspace_id = $1 AND user_id = $2",
      [id, userId],
    );
    if (!member) return { error: "Forbidden", status: 403 };
  }
  if (!workspace.agent_url) return { error: "Workspace agent not running", status: 503 };
  return { workspace };
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; op?: string[] }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) return errorResponse("Unauthorized", 401);

  const { id, op } = await params;
  const result = await getWorkspace(id, userId);
  if ("error" in result) return errorResponse(result.error as string, result.status);
  const { workspace } = result;

  const operation = Array.isArray(op) ? op[0] : undefined;
  if (operation !== "find" && operation !== "grep") {
    return errorResponse("Unknown search operation. Use /search/find or /search/grep.", 400);
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    // empty body is OK for `find` (lists all files)
  }

  try {
    const targetUrl = `${workspace.agent_url}/search/${operation}`;
    const response = await fetch(targetUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forge-Agent-Token": workspace.agent_token || "",
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorText = await response.text();
      return errorResponse(`Search failed: ${errorText}`, response.status);
    }

    const data = await response.json();
    return jsonResponse(data);
  } catch (err) {
    console.error("Search proxy error:", err);
    return errorResponse(
      `Search error: ${err instanceof Error ? err.message : String(err)}`,
      502,
    );
  }
}
