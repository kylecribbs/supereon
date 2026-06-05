import { isAdmin, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { getCluster, updateCluster, deleteCluster } from "@/lib/cluster-registry";
import type { UpdateClusterInput } from "@/types";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const { id } = await params;
    const cluster = await getCluster(id);

    if (!cluster) {
      return errorResponse("Cluster not found", 404);
    }

    return jsonResponse({
      data: {
        ...cluster,
        credentials_encrypted: cluster.credentials_encrypted ? "••••••••" : null,
      },
    });
  } catch (error) {
    console.error("[admin/clusters] GET error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to get cluster",
      500,
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const { id } = await params;

    // Check cluster exists
    const existing = await getCluster(id);
    if (!existing) {
      return errorResponse("Cluster not found", 404);
    }

    const body: UpdateClusterInput = await request.json();

    // Validate auth_type if provided
    if (body.auth_type !== undefined) {
      const validAuthTypes = [
        "kubeconfig",
        "service_account_token",
        "username_password",
        "oidc",
        "aws_iam",
        "gcp_service_account",
      ];
      if (!validAuthTypes.includes(body.auth_type)) {
        return errorResponse(
          `auth_type must be one of: ${validAuthTypes.join(", ")}`,
          400,
        );
      }
    }

    const updated = await updateCluster(id, body);

    if (!updated) {
      return errorResponse("Cluster not found after update", 404);
    }

    return jsonResponse({
      data: {
        ...updated,
        credentials_encrypted: updated.credentials_encrypted ? "••••••••" : null,
      },
    });
  } catch (error) {
    console.error("[admin/clusters] PATCH error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to update cluster",
      500,
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const { id } = await params;

    // Check cluster exists
    const existing = await getCluster(id);
    if (!existing) {
      return errorResponse("Cluster not found", 404);
    }

    await deleteCluster(id);

    return jsonResponse({ data: { success: true } });
  } catch (error) {
    console.error("[admin/clusters] DELETE error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to delete cluster",
      500,
    );
  }
}
