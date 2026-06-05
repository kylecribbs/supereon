import { isAdmin, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { revokeClusterAccess } from "@/lib/cluster-registry";
import { queryOne } from "@/lib/db";
import type { ClusterAccess } from "@/types";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; accessId: string }> },
) {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const { accessId } = await params;

    // Check access entry exists
    const existing = await queryOne<ClusterAccess>(
      "SELECT id FROM forge_ui.cluster_access WHERE id = $1",
      [accessId],
    );

    if (!existing) {
      return errorResponse("Access entry not found", 404);
    }

    await revokeClusterAccess(accessId);

    return jsonResponse({ data: { success: true } });
  } catch (error) {
    console.error("[admin/clusters/access] DELETE error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to revoke cluster access",
      500,
    );
  }
}
