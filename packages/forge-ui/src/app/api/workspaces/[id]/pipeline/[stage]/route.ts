import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import { getCurrentUserId } from "@/lib/api-helpers";
import { getPipeline } from "@/lib/pipeline";
import type { PipelineStageRow } from "@/types";

/** Map a DB row to the expected response shape (matching PipelineStageInfo with string logs) */
function formatStageResponse(row: PipelineStageRow) {
  const logs = Array.isArray(row.logs)
    ? row.logs.map(
        (l: { level?: string; message?: string }) =>
          `[${(l.level ?? "INFO").toUpperCase()}] ${l.message ?? ""}`,
      )
    : [];

  return {
    name: row.name,
    status: row.status,
    environment: row.environment,
    started_at: row.started_at,
    completed_at: row.completed_at,
    logs,
    raw_logs: row.logs,
    sort_order: row.sort_order,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; stage: string }> },
) {
  const { id, stage } = await params;

  try {
    const row = await queryOne<PipelineStageRow>(
      `SELECT * FROM forge_ui.pipeline_stages
       WHERE workspace_id = $1 AND name = $2`,
      [id, stage],
    );

    if (!row) {
      return NextResponse.json(
        { error: `Stage "${stage}" not found` },
        { status: 404 },
      );
    }

    return NextResponse.json({ data: formatStageResponse(row) });
  } catch (error) {
    console.error("[pipeline/stage] Failed to get stage:", error);
    return NextResponse.json(
      { error: "Failed to get stage details" },
      { status: 500 },
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; stage: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, stage } = await params;

  try {
    const body = (await request.json()) as {
      action: "start" | "complete" | "fail" | "log";
      message?: string;
      level?: string;
    };

    const now = new Date().toISOString();

    switch (body.action) {
      case "start": {
        await query(
          `UPDATE forge_ui.pipeline_stages
           SET status = 'running', started_at = $3, updated_at = $3
           WHERE workspace_id = $1 AND name = $2`,
          [id, stage, now],
        );

        // Add log entry
        await query(
          `UPDATE forge_ui.pipeline_stages
           SET logs = logs || $1::jsonb, updated_at = NOW()
           WHERE workspace_id = $2 AND name = $3`,
          [
            JSON.stringify([
              {
                timestamp: now,
                level: body.level ?? "info",
                message: body.message ?? `Stage "${stage}" started`,
              },
            ]),
            id,
            stage,
          ],
        );

        break;
      }

      case "complete": {
        await query(
          `UPDATE forge_ui.pipeline_stages
           SET status = 'success', completed_at = $3, updated_at = $3
           WHERE workspace_id = $1 AND name = $2`,
          [id, stage, now],
        );

        await query(
          `UPDATE forge_ui.pipeline_stages
           SET logs = logs || $1::jsonb, updated_at = NOW()
           WHERE workspace_id = $2 AND name = $3`,
          [
            JSON.stringify([
              {
                timestamp: now,
                level: "info",
                message: `Stage "${stage}" completed successfully`,
              },
            ]),
            id,
            stage,
          ],
        );

        break;
      }

      case "fail": {
        await query(
          `UPDATE forge_ui.pipeline_stages
           SET status = 'failed', completed_at = $3, updated_at = $3
           WHERE workspace_id = $1 AND name = $2`,
          [id, stage, now],
        );

        await query(
          `UPDATE forge_ui.pipeline_stages
           SET logs = logs || $1::jsonb, updated_at = NOW()
           WHERE workspace_id = $2 AND name = $3`,
          [
            JSON.stringify([
              {
                timestamp: now,
                level: "error",
                message: body.message ?? `Stage "${stage}" failed`,
              },
            ]),
            id,
            stage,
          ],
        );

        break;
      }

      case "log": {
        await query(
          `UPDATE forge_ui.pipeline_stages
           SET logs = logs || $1::jsonb, updated_at = NOW()
           WHERE workspace_id = $2 AND name = $3`,
          [
            JSON.stringify([
              {
                timestamp: now,
                level: body.level ?? "info",
                message: body.message ?? "",
              },
            ]),
            id,
            stage,
          ],
        );

        break;
      }

      default:
        return NextResponse.json(
          { error: `Unknown action: ${(body as { action: string }).action}` },
          { status: 400 },
        );
    }

    // Log activity
    await query(
      `INSERT INTO forge_ui.workspace_activity (workspace_id, user_id, action, details)
       VALUES ($1, $2, 'pipeline_stage_update', $3::jsonb)`,
      [
        id,
        userId,
        JSON.stringify({
          stage,
          action: body.action,
          message: body.message ?? null,
        }),
      ],
    );

    // Return updated pipeline
    const stages = await getPipeline(id);

    return NextResponse.json({
      data: {
        message: `Stage "${stage}" updated: ${body.action}`,
        stages,
      },
    });
  } catch (error) {
    console.error("[pipeline/stage] Failed to update stage:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to update stage",
      },
      { status: 500 },
    );
  }
}
