import { NextRequest } from "next/server";
import { queryOne } from "@/lib/db";
import { getCurrentUserId, errorResponse, jsonResponse } from "@/lib/api-helpers";

/**
 * File operations API for workspace IDE.
 * Proxies file operations to the workspace agent.
 * 
 * GET    /api/workspaces/[id]/files?path=...     - List directory
 * GET    /api/workspaces/[id]/files/content?path=... - Read file
 * PUT    /api/workspaces/[id]/files/content?path=... - Write file
 * DELETE /api/workspaces/[id]/files/content?path=... - Delete file
 */

async function getWorkspace(id: string, userId: string) {
  const workspace = await queryOne<{
    id: string;
    owner_id: string;
    slug: string;
    agent_url: string | null;
    agent_token: string | null;
  }>(
    "SELECT id, owner_id, slug, agent_url, agent_token FROM forge_ui.workspaces WHERE id = $1",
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

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; path?: string[] }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) return errorResponse("Unauthorized", 401);

  const { id, path: urlPath } = await params;
  const result = await getWorkspace(id, userId);
  if ("error" in result) return errorResponse(result.error as string, result.status);
  const { workspace } = result;

  const { searchParams } = new URL(request.url);
  const filePath = searchParams.get("path") || "";
  const isContent = Array.isArray(urlPath) && urlPath[0] === "content";

  try {
    const endpoint = isContent ? "files/content" : "files";
    const targetUrl = `${workspace.agent_url}/${endpoint}?path=${encodeURIComponent(filePath)}`;
    const response = await fetch(targetUrl, {
      headers: {
        "X-Forge-Agent-Token": workspace.agent_token || "",
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      return errorResponse(`File operation failed: ${errorText}`, response.status);
    }

    const data = await response.json();
    return jsonResponse(data);
  } catch (err) {
    console.error("File operation error:", err);
    return errorResponse(
      `File operation error: ${err instanceof Error ? err.message : String(err)}`,
      502,
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; path?: string[] }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) return errorResponse("Unauthorized", 401);

  const { id } = await params;
  const result = await getWorkspace(id, userId);
  if ("error" in result) return errorResponse(result.error as string, result.status);
  const { workspace } = result;

  const { searchParams } = new URL(request.url);
  const filePath = searchParams.get("path");
  if (!filePath) return errorResponse("'path' query parameter is required", 400);

  try {
    const content = await request.text();
    const targetUrl = `${workspace.agent_url}/files/content?path=${encodeURIComponent(filePath)}`;
    const response = await fetch(targetUrl, {
      method: "PUT",
      headers: {
        "Content-Type": "text/plain",
        "X-Forge-Agent-Token": workspace.agent_token || "",
      },
      body: content,
    });

    if (!response.ok) {
      const errorText = await response.text();
      return errorResponse(`File write failed: ${errorText}`, response.status);
    }

    const data = await response.json();
    return jsonResponse(data);
  } catch (err) {
    console.error("File write error:", err);
    return errorResponse(
      `File write error: ${err instanceof Error ? err.message : String(err)}`,
      502,
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; path?: string[] }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) return errorResponse("Unauthorized", 401);

  const { id } = await params;
  const result = await getWorkspace(id, userId);
  if ("error" in result) return errorResponse(result.error as string, result.status);
  const { workspace } = result;

  const { searchParams } = new URL(request.url);
  const filePath = searchParams.get("path");
  if (!filePath) return errorResponse("'path' query parameter is required", 400);

  try {
    const targetUrl = `${workspace.agent_url}/files/content?path=${encodeURIComponent(filePath)}`;
    const response = await fetch(targetUrl, {
      method: "DELETE",
      headers: {
        "X-Forge-Agent-Token": workspace.agent_token || "",
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      return errorResponse(`File delete failed: ${errorText}`, response.status);
    }

    return jsonResponse({ success: true });
  } catch (err) {
    console.error("File delete error:", err);
    return errorResponse(
      `File delete error: ${err instanceof Error ? err.message : String(err)}`,
      502,
    );
  }
}
