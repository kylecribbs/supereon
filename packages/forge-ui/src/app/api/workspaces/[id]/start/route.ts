import { query, queryOne } from "@/lib/db";
import { getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { getK8sClient } from "@/lib/k8s-client";
import type { Workspace } from "@/types";

// ── POST /api/workspaces/[id]/start — Start workspace container ──
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return errorResponse("Unauthorized", 401);
  }

  const { id } = await params;

  // Check access
  const workspace = await queryOne<Workspace>(
    `SELECT id, k8s_namespace FROM forge_ui.workspaces WHERE id = $1 AND status != 'deleted'`,
    [id],
  );

  if (!workspace) {
    return errorResponse("Workspace not found", 404);
  }

  if (!workspace.k8s_namespace) {
    return errorResponse("Workspace has no namespace provisioned", 400);
  }

  try {
    const k8s = getK8sClient();
    await k8s.startWorkspaceAgent(workspace.k8s_namespace);

    // Update status
    const updated = await queryOne<Workspace>(
      `UPDATE forge_ui.workspaces SET status = 'running', updated_at = NOW() WHERE id = $1 RETURNING *`,
      [id],
    );

    if (!updated) {
      return errorResponse("Failed to update workspace status", 500);
    }

    // Log activity
    await query(
      `INSERT INTO forge_ui.workspace_activity (workspace_id, user_id, action, details)
       VALUES ($1, $2, 'started', $3)`,
      [id, userId, JSON.stringify({})],
    );

    return jsonResponse({ data: updated });
  } catch (err) {
    console.error("[forge-ui] Failed to start workspace:", err);
    return errorResponse(
      err instanceof Error ? err.message : "Failed to start workspace",
      500,
    );
  }
}