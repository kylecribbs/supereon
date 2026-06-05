import { isAdmin, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { checkClusterHealth, getCluster } from "@/lib/cluster-registry";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const { id } = await params;

    // Check cluster exists
    const cluster = await getCluster(id);
    if (!cluster) {
      return errorResponse("Cluster not found", 404);
    }

    const result = await checkClusterHealth(id);

    return jsonResponse({ data: result });
  } catch (error) {
    console.error("[admin/clusters/health] POST error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to check cluster health",
      500,
    );
  }
}
