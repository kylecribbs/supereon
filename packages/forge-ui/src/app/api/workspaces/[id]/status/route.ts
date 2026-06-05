import { queryOne } from "@/lib/db";
import { getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { getK8sClient } from "@/lib/k8s-client";
import type { Workspace } from "@/types";

// ── GET /api/workspaces/[id]/status — Get workspace container status ──
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return errorResponse("Unauthorized", 401);
  }

  const { id } = await params;

  const workspace = await queryOne<Workspace>(
    `SELECT id, status, container_pod, k8s_namespace, opencode_url, ide_url, agent_url FROM forge_ui.workspaces WHERE id = $1 AND status != 'deleted'`,
    [id],
  );

  if (!workspace) {
    return errorResponse("Workspace not found", 404);
  }

  // Get pod status from K8s if we have namespace and pod info
  let k8sStatus: "running" | "stopped" | "error" | "unknown" = "unknown";

  if (workspace.k8s_namespace && workspace.container_pod) {
    try {
      const client = getK8sClient();
      k8sStatus = await client.getPodStatus(
        workspace.k8s_namespace,
        workspace.container_pod,
      );
    } catch (err) {
      console.error("[forge-ui] Failed to get pod status:", err);
      // Fallback to DB status
      if (workspace.status === "running") {
        k8sStatus = "running";
      } else if (workspace.status === "stopped") {
        k8sStatus = "stopped";
      } else {
        k8sStatus = "unknown";
      }
    }
  } else {
    // No K8s info — use DB status
    if (workspace.status === "running") {
      k8sStatus = "running";
    } else if (workspace.status === "stopped") {
      k8sStatus = "stopped";
    }
  }

  return jsonResponse({
    data: {
      id: workspace.id,
      status: workspace.status,
      k8s_status: k8sStatus,
      container_pod: workspace.container_pod,
      opencode_url: workspace.opencode_url,
      ide_url: workspace.ide_url,
      agent_url: workspace.agent_url,
    },
  });
}