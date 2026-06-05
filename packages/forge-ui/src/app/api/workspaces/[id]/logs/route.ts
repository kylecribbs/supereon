import { queryOne } from "@/lib/db";
import { getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { getK8sClient } from "@/lib/k8s-client";
import type { Workspace } from "@/types";

// ── GET /api/workspaces/[id]/logs — Get workspace pod logs ──
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return errorResponse("Unauthorized", 401);
  }

  const { id } = await params;

  const workspace = await queryOne<Workspace>(
    `SELECT id, k8s_namespace, container_pod FROM forge_ui.workspaces WHERE id = $1 AND status != 'deleted'`,
    [id],
  );

  if (!workspace) {
    return errorResponse("Workspace not found", 404);
  }

  if (!workspace.k8s_namespace) {
    return errorResponse("Workspace has no namespace provisioned", 400);
  }

  // Parse optional query params
  const url = new URL(request.url);
  const tailParam = url.searchParams.get("tail");
  const tail = tailParam ? parseInt(tailParam, 10) : 100;
  const container = url.searchParams.get("container") ?? undefined;

  try {
    const k8s = getK8sClient();

    // Determine pod name: use container_pod from DB, or auto-discover
    let podName = workspace.container_pod ?? undefined;

    const logs = await k8s.getPodLogs(
      workspace.k8s_namespace,
      podName!,
      container,
      tail,
    );

    return jsonResponse({ data: { logs, pod: podName } });
  } catch (err) {
    console.error("[forge-ui] Failed to get workspace logs:", err);
    return errorResponse(
      err instanceof Error ? err.message : "Failed to get workspace logs",
      500,
    );
  }
}
