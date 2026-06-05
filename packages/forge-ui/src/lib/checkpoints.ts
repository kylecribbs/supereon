/**
 * Checkpoint Service
 *
 * Creates git-backed checkpoints before AI makes changes.
 * Supports listing, reverting, and diffing checkpoints.
 */

import { query, queryOne } from "@/lib/db";
import { getK8sClient } from "@/lib/k8s-client";

export interface Checkpoint {
  id: string;
  workspace_id: string;
  session_id: string | null;
  message_id: string | null;
  git_commit_sha: string;
  description: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

/**
 * Create a checkpoint by committing current workspace state to git.
 */
export async function createCheckpoint(params: {
  workspaceId: string;
  sessionId?: string;
  messageId?: string;
  description?: string;
  metadata?: Record<string, unknown>;
}): Promise<Checkpoint> {
  const { workspaceId, sessionId, messageId, description, metadata } = params;

  // Try to create a git commit in the workspace container
  let gitCommitSha = "no-git";
  try {
    const workspace = await queryOne<{
      id: string;
      k8s_namespace: string | null;
      container_pod: string | null;
    }>(
      "SELECT id, k8s_namespace, container_pod FROM forge_ui.workspaces WHERE id = $1",
      [workspaceId],
    );

    if (workspace?.k8s_namespace && workspace?.container_pod) {
      const k8s = getK8sClient();

      // Stage all changes
      await k8s.execCommand(
        workspace.k8s_namespace,
        workspace.container_pod,
        "git add -A",
      );

      // Commit with timestamp
      const commitMsg = description ?? `Checkpoint: ${new Date().toISOString()}`;
      await k8s.execCommand(
        workspace.k8s_namespace,
        workspace.container_pod,
        `git commit -m ${JSON.stringify(commitMsg)} --allow-empty`,
      );

      // Get the commit SHA
      const shaResult = await k8s.execCommand(
        workspace.k8s_namespace,
        workspace.container_pod,
        "git rev-parse HEAD",
      );
      gitCommitSha = shaResult.trim();
    }
  } catch (err) {
    console.warn("[checkpoints] Failed to create git commit:", err);
    // Continue without git — still create the checkpoint record
  }

  const checkpoint = await queryOne<Checkpoint>(
    `INSERT INTO forge_ui.checkpoints (workspace_id, session_id, message_id, git_commit_sha, description, metadata)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [
      workspaceId,
      sessionId ?? null,
      messageId ?? null,
      gitCommitSha,
      description ?? null,
      JSON.stringify(metadata ?? {}),
    ],
  );

  if (!checkpoint) {
    throw new Error("Failed to create checkpoint");
  }

  return checkpoint;
}

/**
 * List checkpoints for a workspace, optionally filtered by session.
 */
export async function listCheckpoints(
  workspaceId: string,
  sessionId?: string,
): Promise<Checkpoint[]> {
  if (sessionId) {
    return query<Checkpoint>(
      `SELECT * FROM forge_ui.checkpoints
       WHERE workspace_id = $1 AND session_id = $2
       ORDER BY created_at DESC`,
      [workspaceId, sessionId],
    );
  }

  return query<Checkpoint>(
    `SELECT * FROM forge_ui.checkpoints
     WHERE workspace_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [workspaceId],
  );
}

/**
 * Get a single checkpoint by ID.
 */
export async function getCheckpoint(
  checkpointId: string,
): Promise<Checkpoint | null> {
  return queryOne<Checkpoint>(
    "SELECT * FROM forge_ui.checkpoints WHERE id = $1",
    [checkpointId],
  );
}

/**
 * Revert workspace to a specific checkpoint.
 * Uses git reset --hard to the checkpoint's commit SHA.
 */
export async function revertToCheckpoint(
  checkpointId: string,
): Promise<{ success: boolean; message: string }> {
  const checkpoint = await getCheckpoint(checkpointId);
  if (!checkpoint) {
    return { success: false, message: "Checkpoint not found" };
  }

  if (checkpoint.git_commit_sha === "no-git") {
    return { success: false, message: "No git state to revert to" };
  }

  try {
    const workspace = await queryOne<{
      id: string;
      k8s_namespace: string | null;
      container_pod: string | null;
    }>(
      "SELECT id, k8s_namespace, container_pod FROM forge_ui.workspaces WHERE id = $1",
      [checkpoint.workspace_id],
    );

    if (!workspace?.k8s_namespace || !workspace?.container_pod) {
      return { success: false, message: "Workspace container not available" };
    }

    const k8s = getK8sClient();

    // Hard reset to the checkpoint commit
    await k8s.execCommand(
      workspace.k8s_namespace,
      workspace.container_pod,
      `git reset --hard ${checkpoint.git_commit_sha}`,
    );

    // Clean untracked files
    await k8s.execCommand(
      workspace.k8s_namespace,
      workspace.container_pod,
      "git clean -fd",
    );

    return {
      success: true,
      message: `Reverted to checkpoint: ${checkpoint.description ?? checkpoint.git_commit_sha.slice(0, 8)}`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to revert";
    return { success: false, message };
  }
}

/**
 * Delete a checkpoint.
 */
export async function deleteCheckpoint(
  checkpointId: string,
): Promise<boolean> {
  const result = await query(
    "DELETE FROM forge_ui.checkpoints WHERE id = $1",
    [checkpointId],
  );
  return result.length > 0;
}
