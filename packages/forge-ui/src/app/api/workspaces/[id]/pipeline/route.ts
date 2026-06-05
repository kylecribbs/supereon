import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { gatewayClient } from "@/lib/gateway-client";
import { getCurrentUserId } from "@/lib/api-helpers";
import {
  getPipeline,
  promoteStage,
  failStage,
  resetPipeline,
} from "@/lib/pipeline";
import type { PipelineStage } from "@/types";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  try {
    const stages = await getPipeline(id);

    // Determine current_stage: the one that's running, or the last success
    let currentStage: PipelineStage | null = null;
    const running = stages.find((s) => s.status === "running");
    if (running) {
      currentStage = running.name;
    } else {
      // Find the last stage with success status in order
      const lastSuccess = [...stages].reverse().find((s) => s.status === "success");
      if (lastSuccess) {
        currentStage = lastSuccess.name;
      }
    }

    return NextResponse.json({
      data: {
        workspace_id: id,
        stages,
        current_stage: currentStage,
      },
    });
  } catch (error) {
    console.error("[pipeline] Failed to get pipeline:", error);
    return NextResponse.json(
      { error: "Failed to get pipeline status" },
      { status: 500 },
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const body = (await request.json()) as {
      action: "promote" | "fail" | "reset";
      stageName?: string;
      error?: string;
      from_environment?: string;
      to_environment?: string;
      image_tag?: string;
      app_name?: string;
    };

    switch (body.action) {
      case "promote": {
        if (!body.stageName) {
          return NextResponse.json(
            { error: "stageName is required for promote action" },
            { status: 400 },
          );
        }

        const stages = await promoteStage(id, body.stageName);

        // If promoting deploy stage, also trigger gateway promotion
        if (body.stageName === "deploy") {
          try {
            await gatewayClient.promote({
              app_name: body.app_name ?? "unknown",
              from_environment: body.from_environment ?? "dev",
              to_environment: body.to_environment ?? "staging",
              image_tag: body.image_tag ?? "latest",
            });
          } catch (gwError) {
            console.warn(
              "[pipeline] Gateway promotion failed (non-fatal):",
              gwError,
            );
          }
        }

        // Log activity
        await query(
          `INSERT INTO forge_ui.workspace_activity (workspace_id, user_id, action, details)
           VALUES ($1, $2, 'pipeline_promote', $3::jsonb)`,
          [
            id,
            userId,
            JSON.stringify({
              stage: body.stageName,
              action: "promote",
            }),
          ],
        );

        return NextResponse.json({
          data: {
            message: `Stage "${body.stageName}" promoted successfully`,
            stages,
          },
        });
      }

      case "fail": {
        if (!body.stageName || !body.error) {
          return NextResponse.json(
            { error: "stageName and error are required for fail action" },
            { status: 400 },
          );
        }

        await failStage(id, body.stageName, body.error);

        // Log activity
        await query(
          `INSERT INTO forge_ui.workspace_activity (workspace_id, user_id, action, details)
           VALUES ($1, $2, 'pipeline_fail', $3::jsonb)`,
          [
            id,
            userId,
            JSON.stringify({
              stage: body.stageName,
              error: body.error,
            }),
          ],
        );

        const stages = await getPipeline(id);

        return NextResponse.json({
          data: {
            message: `Stage "${body.stageName}" marked as failed`,
            stages,
          },
        });
      }

      case "reset": {
        const stages = await resetPipeline(id);

        // Log activity
        await query(
          `INSERT INTO forge_ui.workspace_activity (workspace_id, user_id, action, details)
           VALUES ($1, $2, 'pipeline_reset', $3::jsonb)`,
          [
            id,
            userId,
            JSON.stringify({ action: "reset" }),
          ],
        );

        return NextResponse.json({
          data: {
            message: "Pipeline has been reset",
            stages,
          },
        });
      }

      default:
        return NextResponse.json(
          { error: `Unknown action: ${(body as { action: string }).action}` },
          { status: 400 },
        );
    }
  } catch (error) {
    console.error("[pipeline] Failed to process pipeline action:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to process pipeline action",
      },
      { status: 500 },
    );
  }
}
