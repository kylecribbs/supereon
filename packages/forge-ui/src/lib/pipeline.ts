import { query, queryOne } from "@/lib/db";
import type { PipelineStageInfo, PipelineStageRow } from "@/types";

const DEFAULT_STAGES: Array<{
  name: string;
  environment: "dev" | "staging" | "production";
  sort_order: number;
}> = [
  { name: "init", environment: "dev", sort_order: 0 },
  { name: "build", environment: "dev", sort_order: 1 },
  { name: "scan", environment: "dev", sort_order: 2 },
  { name: "test", environment: "dev", sort_order: 3 },
  { name: "deploy", environment: "staging", sort_order: 4 },
  { name: "verify", environment: "production", sort_order: 5 },
];

/** Map a DB row to PipelineStageInfo for frontend consumption */
function rowToStageInfo(row: PipelineStageRow): PipelineStageInfo {
  return {
    name: row.name as PipelineStageInfo["name"],
    status: row.status,
    environment: row.environment,
    started_at: row.started_at,
    completed_at: row.completed_at,
    logs: formatLogs(row.logs),
  };
}

/** Format JSONB logs array to string array for frontend backward compat */
function formatLogs(
  logs: Array<{ timestamp: string; level: string; message: string }> | null,
): string[] {
  if (!logs || !Array.isArray(logs) || logs.length === 0) return [];
  return logs.map(
    (l) => `[${l.level?.toUpperCase() ?? "INFO"}] ${l.message ?? ""}`,
  );
}

/**
 * Initialize the 6 default pipeline stages for a workspace.
 * Skips any stages that already exist (idempotent).
 */
export async function initPipeline(
  workspaceId: string,
): Promise<PipelineStageInfo[]> {
  const now = new Date().toISOString();

  for (const stage of DEFAULT_STAGES) {
    await query(
      `INSERT INTO forge_ui.pipeline_stages
       (workspace_id, name, environment, status, sort_order, created_at, updated_at)
       VALUES ($1, $2, $3, 'pending', $4, $5, $5)
       ON CONFLICT (workspace_id, name, environment) DO NOTHING`,
      [workspaceId, stage.name, stage.environment, stage.sort_order, now],
    );
  }

  return getPipeline(workspaceId);
}

/**
 * Get pipeline stages for a workspace, auto-initializing if none exist.
 */
export async function getPipeline(
  workspaceId: string,
): Promise<PipelineStageInfo[]> {
  const rows = await query<PipelineStageRow>(
    `SELECT * FROM forge_ui.pipeline_stages
     WHERE workspace_id = $1
     ORDER BY sort_order ASC`,
    [workspaceId],
  );

  if (rows.length === 0) {
    return initPipeline(workspaceId);
  }

  return rows.map(rowToStageInfo);
}

/**
 * Get the raw DB rows for a workspace pipeline (internal use).
 */
export async function getPipelineRows(
  workspaceId: string,
): Promise<PipelineStageRow[]> {
  return query<PipelineStageRow>(
    `SELECT * FROM forge_ui.pipeline_stages
     WHERE workspace_id = $1
     ORDER BY sort_order ASC`,
    [workspaceId],
  );
}

/**
 * Promote a stage: mark current stage as success, start next stage.
 * Returns the updated pipeline stages.
 */
export async function promoteStage(
  workspaceId: string,
  stageName: string,
): Promise<PipelineStageInfo[]> {
  const now = new Date().toISOString();

  // Get the current stage
  const currentStage = await queryOne<PipelineStageRow>(
    `SELECT * FROM forge_ui.pipeline_stages
     WHERE workspace_id = $1 AND name = $2`,
    [workspaceId, stageName],
  );

  if (!currentStage) {
    throw new Error(`Stage "${stageName}" not found for workspace ${workspaceId}`);
  }

  // Mark current stage as success
  await query(
    `UPDATE forge_ui.pipeline_stages
     SET status = 'success', completed_at = $3, updated_at = $3
     WHERE workspace_id = $1 AND name = $2`,
    [workspaceId, stageName, now],
  );

  // Add log entry to current stage
  await addStageLog(workspaceId, stageName, "info", `Promoted to ${stageName} — completed`);

  // Find and start the next stage (by sort_order)
  const nextStage = await queryOne<PipelineStageRow>(
    `SELECT * FROM forge_ui.pipeline_stages
     WHERE workspace_id = $1 AND sort_order > $2
     ORDER BY sort_order ASC
     LIMIT 1`,
    [workspaceId, currentStage.sort_order],
  );

  if (nextStage) {
    await query(
      `UPDATE forge_ui.pipeline_stages
       SET status = 'running', started_at = $3, updated_at = $3
       WHERE workspace_id = $1 AND name = $2`,
      [workspaceId, nextStage.name, now],
    );

    await addStageLog(
      workspaceId,
      nextStage.name,
      "info",
      `Stage started — awaiting completion`,
    );
  }

  return getPipeline(workspaceId);
}

/**
 * Mark a stage as failed with an error message.
 */
export async function failStage(
  workspaceId: string,
  stageName: string,
  error: string,
): Promise<void> {
  const now = new Date().toISOString();

  await query(
    `UPDATE forge_ui.pipeline_stages
     SET status = 'failed', completed_at = $3, updated_at = $3
     WHERE workspace_id = $1 AND name = $2`,
    [workspaceId, stageName, now],
  );

  await addStageLog(workspaceId, stageName, "error", error);
}

/**
 * Append a log entry to a stage's logs JSONB array.
 */
export async function addStageLog(
  workspaceId: string,
  stageName: string,
  level: string,
  message: string,
): Promise<void> {
  const logEntry = JSON.stringify([
    { timestamp: new Date().toISOString(), level, message },
  ]);

  await query(
    `UPDATE forge_ui.pipeline_stages
     SET logs = logs || $1::jsonb, updated_at = NOW()
     WHERE workspace_id = $2 AND name = $3`,
    [logEntry, workspaceId, stageName],
  );
}

/**
 * Reset the pipeline: delete all stages and re-initialize.
 */
export async function resetPipeline(
  workspaceId: string,
): Promise<PipelineStageInfo[]> {
  await query(
    `DELETE FROM forge_ui.pipeline_stages WHERE workspace_id = $1`,
    [workspaceId],
  );

  return initPipeline(workspaceId);
}
