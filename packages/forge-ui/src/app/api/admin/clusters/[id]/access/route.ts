import { isAdmin, getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { listClusterAccess, grantClusterAccess, getCluster } from "@/lib/cluster-registry";
import type { GrantClusterAccessInput } from "@/types";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const { id: clusterId } = await params;

    // Check cluster exists
    const cluster = await getCluster(clusterId);
    if (!cluster) {
      return errorResponse("Cluster not found", 404);
    }

    const accessEntries = await listClusterAccess(clusterId);

    return jsonResponse({ data: accessEntries });
  } catch (error) {
    console.error("[admin/clusters/access] GET error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to list cluster access entries",
      500,
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const userId = await getCurrentUserId();
    if (!userId) {
      return errorResponse("Unauthorized", 401);
    }

    const { id: clusterId } = await params;

    // Check cluster exists
    const cluster = await getCluster(clusterId);
    if (!cluster) {
      return errorResponse("Cluster not found", 404);
    }

    const body: GrantClusterAccessInput = await request.json();

    if (!body.principal_type || typeof body.principal_type !== "string") {
      return errorResponse("principal_type is required", 400);
    }

    const validPrincipalTypes = ["user", "group", "workspace"];
    if (!validPrincipalTypes.includes(body.principal_type)) {
      return errorResponse(
        `principal_type must be one of: ${validPrincipalTypes.join(", ")}`,
        400,
      );
    }

    if (!body.principal_id || typeof body.principal_id !== "string") {
      return errorResponse("principal_id is required", 400);
    }

    if (!body.permission || typeof body.permission !== "string") {
      return errorResponse("permission is required", 400);
    }

    const validPermissions = ["admin", "use", "view"];
    if (!validPermissions.includes(body.permission)) {
      return errorResponse(
        `permission must be one of: ${validPermissions.join(", ")}`,
        400,
      );
    }

    const accessEntry = await grantClusterAccess(
      clusterId,
      {
        principal_type: body.principal_type,
        principal_id: body.principal_id,
        permission: body.permission,
      },
      userId,
    );

    return jsonResponse({ data: accessEntry }, 201);
  } catch (error) {
    console.error("[admin/clusters/access] POST error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to grant cluster access",
      500,
    );
  }
}
