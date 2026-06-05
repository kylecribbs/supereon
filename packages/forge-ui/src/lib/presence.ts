/**
 * Presence Service
 *
 * Tracks online users per workspace using heartbeats
 * and provides real-time presence updates.
 */

import { query } from "@/lib/db";

export interface PresenceUser {
  user_id: string;
  user_name: string;
  user_email: string;
  workspace_id: string;
  status: "active" | "idle" | "offline";
  current_page: string | null;
  last_heartbeat: string;
}

/**
 * Update or create a presence heartbeat for a user in a workspace.
 */
export async function updatePresence(params: {
  userId: string;
  userName: string;
  userEmail: string;
  workspaceId: string;
  currentPage?: string;
}): Promise<void> {
  const { userId, userName, userEmail, workspaceId, currentPage } = params;

  // Use a simple presence table approach via PostgreSQL
  // We'll use an upsert pattern with the workspace_activity table
  // For now, store presence in a dedicated table
  await query(
    `INSERT INTO forge_ui.workspace_presence (user_id, user_name, user_email, workspace_id, status, current_page, last_heartbeat)
     VALUES ($1, $2, $3, $4, 'active', $5, NOW())
     ON CONFLICT (user_id, workspace_id)
     DO UPDATE SET status = 'active', current_page = $5, last_heartbeat = NOW()`,
    [userId, userName, userEmail, workspaceId, currentPage ?? null],
  );
}

/**
 * Get all online users for a workspace.
 */
export async function getWorkspacePresence(
  workspaceId: string,
): Promise<PresenceUser[]> {
  // Mark users as offline if no heartbeat for 60 seconds
  await query(
    `UPDATE forge_ui.workspace_presence
     SET status = 'offline'
     WHERE workspace_id = $1 AND last_heartbeat < NOW() - INTERVAL '60 seconds'`,
    [workspaceId],
  );

  return query<PresenceUser>(
    `SELECT user_id, user_name, user_email, workspace_id, status, current_page, last_heartbeat
     FROM forge_ui.workspace_presence
     WHERE workspace_id = $1 AND status != 'offline'
     ORDER BY last_heartbeat DESC`,
    [workspaceId],
  );
}

/**
 * Mark a user as offline in a workspace.
 */
export async function leavePresence(
  userId: string,
  workspaceId: string,
): Promise<void> {
  await query(
    `UPDATE forge_ui.workspace_presence
     SET status = 'offline'
     WHERE user_id = $1 AND workspace_id = $2`,
    [userId, workspaceId],
  );
}

/**
 * Set a user as idle.
 */
export async function setIdle(
  userId: string,
  workspaceId: string,
): Promise<void> {
  await query(
    `UPDATE forge_ui.workspace_presence
     SET status = 'idle'
     WHERE user_id = $1 AND workspace_id = $2`,
    [userId, workspaceId],
  );
}
