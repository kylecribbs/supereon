import { query, queryOne } from "@/lib/db";
import { getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { getK8sClient } from "@/lib/k8s-client";
import type { Workspace } from "@/types";

// ── POST /api/workspaces/[id]/restart — Restart workspace deployment ──
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return errorResponse("Unauthorized", 401);
  }

  const { id } = await params;

  // Check ownership: only owner can restart
  const workspace = await queryOne<Workspace>(
    "SELECT id, owner_id, k8s_namespace, container_pod FROM forge_ui.workspaces WHERE id = $1 AND status != 'deleted'",
    [id],
  );

  if (!workspace) {
    return errorResponse("Workspace not found", 404);
  }

  if (workspace.owner_id !== userId) {
    return errorResponse("Only workspace owners can restart the workspace", 403);
  }

  if (!workspace.k8s_namespace) {
    return errorResponse("Workspace has no namespace provisioned", 400);
  }

  try {
    const k8s = getK8sClient();

    // Derive deployment name from namespace: forge-<slug> → workspace-<slug>
    const deploymentName = workspace.k8s_namespace.replace("forge-", "workspace-");
    await k8s.restartDeployment(workspace.k8s_namespace, deploymentName);

    // Log activity
    await query(
      `INSERT INTO forge_ui.workspace_activity (workspace_id, user_id, action, details)
       VALUES ($1, $2, 'restarted', $3)`,
      [id, userId, JSON.stringify({})],
    );

    return jsonResponse({ data: { success: true } });
  } catch (err) {
    console.error("[forge-ui] Failed to restart workspace:", err);
    return errorResponse(
      err instanceof Error ? err.message : "Failed to restart workspace",
      500,
    );
  }
}
