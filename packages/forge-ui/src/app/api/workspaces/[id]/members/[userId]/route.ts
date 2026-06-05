import { query, queryOne } from "@/lib/db";
import { getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import type { MemberRole } from "@/types";

// ── PATCH /api/workspaces/[id]/members/[userId] — Update member role ──
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; userId: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return errorResponse("Unauthorized", 401);
  }

  const { id: workspaceId, userId: targetUserId } = await params;

  // Check ownership: only owner can change roles
  const workspace = await queryOne<{ id: string; owner_id: string }>(
    "SELECT id, owner_id FROM forge_ui.workspaces WHERE id = $1",
    [workspaceId],
  );

  if (!workspace) {
    return errorResponse("Workspace not found", 404);
  }

  if (workspace.owner_id !== userId) {
    return errorResponse("Only workspace owners can change member roles", 403);
  }

  // Prevent changing owner role
  if (targetUserId === workspace.owner_id) {
    return errorResponse("Cannot change workspace owner role", 400);
  }

  // Check if member exists
  const member = await queryOne<{ user_id: string; role: string }>(
    "SELECT user_id, role FROM forge_ui.workspace_members WHERE workspace_id = $1 AND user_id = $2",
    [workspaceId, targetUserId],
  );

  if (!member) {
    return errorResponse("Member not found", 404);
  }

  let body: { role: MemberRole };
  try {
    body = await request.json();
  } catch {
    return errorResponse("Invalid JSON body", 400);
  }

  if (!body.role || typeof body.role !== "string") {
    return errorResponse("role is required", 400);
  }

  const validRoles: MemberRole[] = ["editor", "viewer", "owner"];
  if (!validRoles.includes(body.role)) {
    return errorResponse(`role must be one of: ${validRoles.join(", ")}`, 400);
  }

  // Update role
  await query(
    "UPDATE forge_ui.workspace_members SET role = $1 WHERE workspace_id = $2 AND user_id = $3",
    [body.role, workspaceId, targetUserId],
  );

  // Log activity
  await query(
    `INSERT INTO forge_ui.workspace_activity (workspace_id, user_id, action, details)
     VALUES ($1, $2, 'member_role_changed', $3)`,
    [workspaceId, userId, JSON.stringify({ user_id: targetUserId, old_role: member.role, new_role: body.role })],
  );

  return jsonResponse({
    data: {
      workspace_id: workspaceId,
      user_id: targetUserId,
      role: body.role,
      updated_at: new Date().toISOString(),
    },
  });
}

// ── DELETE /api/workspaces/[id]/members/[userId] — Remove member ──
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; userId: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return errorResponse("Unauthorized", 401);
  }

  const { id: workspaceId, userId: targetUserId } = await params;

  // Check ownership: only owner can remove members
  const workspace = await queryOne<{ id: string; owner_id: string }>(
    "SELECT id, owner_id FROM forge_ui.workspaces WHERE id = $1",
    [workspaceId],
  );

  if (!workspace) {
    return errorResponse("Workspace not found", 404);
  }

  if (workspace.owner_id !== userId) {
    return errorResponse("Only workspace owners can remove members", 403);
  }

  // Prevent removing owner (though they shouldn't be in the members table)
  if (targetUserId === workspace.owner_id) {
    return errorResponse("Cannot remove workspace owner", 400);
  }

  // Check if member exists
  const member = await queryOne<{ user_id: string; role: string }>(
    "SELECT user_id, role FROM forge_ui.workspace_members WHERE workspace_id = $1 AND user_id = $2",
    [workspaceId, targetUserId],
  );

  if (!member) {
    return errorResponse("Member not found", 404);
  }

  // Remove member
  await query(
    "DELETE FROM forge_ui.workspace_members WHERE workspace_id = $1 AND user_id = $2",
    [workspaceId, targetUserId],
  );

  // Log activity
  await query(
    `INSERT INTO forge_ui.workspace_activity (workspace_id, user_id, action, details)
     VALUES ($1, $2, 'member_removed', $3)`,
    [workspaceId, userId, JSON.stringify({ user_id: targetUserId, role: member.role })],
  );

  return jsonResponse({
    data: {
      workspace_id: workspaceId,
      user_id: targetUserId,
      removed_at: new Date().toISOString(),
    },
  });
}
