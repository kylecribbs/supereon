import { isAdmin, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { checkAllClusterHealth } from "@/lib/cluster-registry";

export async function POST() {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const results = await checkAllClusterHealth();

    return jsonResponse({ data: results });
  } catch (error) {
    console.error("[admin/clusters/health-all] POST error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to check all cluster health",
      500,
    );
  }
}
