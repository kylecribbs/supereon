import { getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { queryOne } from "@/lib/db";
import {
  getWorkspaceDeployTargets,
  setDeployTarget,
  removeDeployTarget,
} from "@/lib/cluster-registry";
import type { SetDeployTargetInput, DeployEnvironment } from "@/types";

export async function GET(
  _request: Request,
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

    const deployTargets = await getWorkspaceDeployTargets(workspaceId);

    return jsonResponse({ data: deployTargets });
  } catch (error) {
    console.error("[workspaces/deploy-targets] GET error:", error);
    return errorResponse(
      error instanceof Error
        ? error.message
        : "Failed to get workspace deploy targets",
      500,
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return errorResponse("Unauthorized", 401);
    }

    const { id: workspaceId } = await params;

    // Validate workspace exists
    const workspace = await queryOne<{ id: string }>(
      "SELECT id FROM forge_ui.workspaces WHERE id = $1",
      [workspaceId],
    );
    if (!workspace) {
      return errorResponse("Workspace not found", 404);
    }

    const body: SetDeployTargetInput & { _action?: string } = await request.json();

    // Handle DELETE action (remove deploy target)
    if (body._action === "delete") {
      if (!body.environment) {
        return errorResponse("environment is required for delete action", 400);
      }

      const validEnvs: DeployEnvironment[] = ["dev", "staging", "production"];
      if (!validEnvs.includes(body.environment)) {
        return errorResponse(
          `environment must be one of: ${validEnvs.join(", ")}`,
          400,
        );
      }

      await removeDeployTarget(workspaceId, body.environment);
      return jsonResponse({ data: { success: true } });
    }

    // Set deploy target
    if (!body.cluster_id || typeof body.cluster_id !== "string") {
      return errorResponse("cluster_id is required", 400);
    }

    if (!body.environment || typeof body.environment !== "string") {
      return errorResponse("environment is required", 400);
    }

    const validEnvironments: DeployEnvironment[] = ["dev", "staging", "production"];
    if (!validEnvironments.includes(body.environment)) {
      return errorResponse(
        `environment must be one of: ${validEnvironments.join(", ")}`,
        400,
      );
    }

    const deployTarget = await setDeployTarget(workspaceId, {
      cluster_id: body.cluster_id,
      environment: body.environment as DeployEnvironment,
      namespace: body.namespace,
      config: body.config,
    });

    return jsonResponse({ data: deployTarget }, 201);
  } catch (error) {
    console.error("[workspaces/deploy-targets] POST error:", error);
    return errorResponse(
      error instanceof Error
        ? error.message
        : "Failed to set workspace deploy target",
      500,
    );
  }
}
