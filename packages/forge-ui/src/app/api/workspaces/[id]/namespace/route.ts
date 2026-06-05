import { getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { queryOne } from "@/lib/db";
import {
  getNamespacePods,
  getNamespaceDeployments,
  getNamespaceServices,
  getNamespacePVCs,
  getNamespaceEvents,
  getNamespaceStats,
} from "@/lib/cluster-registry";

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

    if (!clusterId) {
      return errorResponse("cluster_id query parameter is required", 400);
    }

    if (!namespace) {
      return errorResponse("namespace query parameter is required", 400);
    }

    const [pods, deployments, services, pvcs, events, stats] = await Promise.all([
      getNamespacePods(clusterId, namespace),
      getNamespaceDeployments(clusterId, namespace),
      getNamespaceServices(clusterId, namespace),
      getNamespacePVCs(clusterId, namespace),
      getNamespaceEvents(clusterId, namespace),
      getNamespaceStats(clusterId, namespace),
    ]);

    return jsonResponse({
      data: {
        pods,
        deployments,
        services,
        pvcs,
        events,
        stats,
      },
    });
  } catch (error) {
    console.error("[workspaces/namespace] GET error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to get namespace data",
      500,
    );
  }
}
