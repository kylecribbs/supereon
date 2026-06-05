import { getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { queryOne } from "@/lib/db";
import { getNamespaceLogs } from "@/lib/cluster-registry";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return errorResponse("Unauthorized", 401);
    }

    const { id: workspaceId } = await params;

    // Validate workspace access
    const workspace = await queryOne<{ id: string }>(
      "SELECT id FROM forge_ui.workspaces WHERE id = $1",
      [workspaceId],
    );
    if (!workspace) {
      return errorResponse("Workspace not found", 404);
    }

    const { searchParams } = new URL(request.url);
    const clusterId = searchParams.get("cluster_id");
    const namespace = searchParams.get("namespace");
    const pod = searchParams.get("pod") || undefined;
    const tail = searchParams.get("tail")
      ? parseInt(searchParams.get("tail")!, 10)
      : undefined;

    if (!clusterId) {
      return errorResponse("cluster_id query parameter is required", 400);
    }

    if (!namespace) {
      return errorResponse("namespace query parameter is required", 400);
    }

    if (tail !== undefined && (isNaN(tail) || tail < 0 || tail > 10000)) {
      return errorResponse("tail must be a number between 0 and 10000", 400);
    }

    const logs = await getNamespaceLogs(clusterId, namespace, pod, tail);

    return jsonResponse({ data: { logs } });
  } catch (error) {
    console.error("[workspaces/namespace/logs] GET error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to get namespace logs",
      500,
    );
  }
}
