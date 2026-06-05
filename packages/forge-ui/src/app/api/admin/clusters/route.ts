import { isAdmin, getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { listClusters, createCluster, ensureLocalCluster } from "@/lib/cluster-registry";
import type { CreateClusterInput } from "@/types";

export async function GET() {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    // Ensure the local cluster is auto-registered before listing
    await ensureLocalCluster().catch((err) => {
      console.warn("[admin/clusters] Local cluster auto-registration failed:", err);
    });

    const clusters = await listClusters();

    // Mask credentials in response
    const masked = clusters.map((c) => ({
      ...c,
      credentials_encrypted: c.credentials_encrypted ? "••••••••" : null,
    }));

    return jsonResponse({ data: masked });
  } catch (error) {
    console.error("[admin/clusters] GET error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to list clusters",
      500,
    );
  }
}

export async function POST(request: Request) {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const userId = await getCurrentUserId();
    if (!userId) {
      return errorResponse("Unauthorized", 401);
    }

    const body: CreateClusterInput = await request.json();

    if (!body.name || typeof body.name !== "string" || body.name.trim().length === 0) {
      return errorResponse("name is required", 400);
    }

    if (!body.endpoint || typeof body.endpoint !== "string") {
      return errorResponse("endpoint is required", 400);
    }

    if (!body.auth_type || typeof body.auth_type !== "string") {
      return errorResponse("auth_type is required", 400);
    }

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

    const cluster = await createCluster(
      {
        name: body.name.trim(),
        description: body.description?.trim() || undefined,
        endpoint: body.endpoint.trim(),
        auth_type: body.auth_type,
        credentials: body.credentials,
        region: body.region?.trim() || undefined,
        tags: body.tags,
        capabilities: body.capabilities,
      },
      userId,
    );

    return jsonResponse(
      {
        data: {
          ...cluster,
          credentials_encrypted: cluster.credentials_encrypted ? "••••••••" : null,
        },
      },
      201,
    );
  } catch (error) {
    console.error("[admin/clusters] POST error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to create cluster",
      500,
    );
  }
}
