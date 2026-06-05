import { query, queryOne } from "@/lib/db";
import { getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import type { WorkspaceMember, MemberRole } from "@/types";

// ── GET /api/workspaces/[id]/members — List workspace members ──
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return errorResponse("Unauthorized", 401);
  }

  const { id: workspaceId } = await params;

  // Check access: user must be owner or member
  const hasAccess = await queryOne<{ has_access: boolean }>(
    `SELECT EXISTS(
       SELECT 1 FROM forge_ui.workspaces w
       LEFT JOIN forge_ui.workspace_members wm ON w.id = wm.workspace_id
       WHERE w.id = $1 AND (w.owner_id = $2 OR wm.user_id = $2)
     ) as has_access`,
    [workspaceId, userId],
  );

  if (!hasAccess?.has_access) {
    return errorResponse("Workspace not found or access denied", 404);
  }

  // Fetch all members with user info (excluding owner — owner is added separately)
  const ownerRow = await queryOne<{ owner_id: string }>(
    "SELECT owner_id FROM forge_ui.workspaces WHERE id = $1",
    [workspaceId],
  );

  const members = await query<WorkspaceMember & { email: string; name: string; platform_role: string }>(
    `SELECT
       wm.workspace_id,
       wm.user_id,
       wm.role,
       wm.invited_at,
       wm.accepted_at,
       u.email,
       u.name,
       u.role as platform_role
     FROM forge_ui.workspace_members wm
     JOIN forge_ui.users u ON wm.user_id = u.id
     WHERE wm.workspace_id = $1 AND wm.user_id != $2
     ORDER BY wm.invited_at ASC`,
    [workspaceId, ownerRow?.owner_id ?? ""],
  );

  // Include owner as a member
  const owner = await queryOne<WorkspaceMember & { email: string; name: string; platform_role: string }>(
    `SELECT
       w.id as workspace_id,
       w.owner_id as user_id,
       'owner' as role,
       w.created_at as invited_at,
       w.created_at as accepted_at,
       u.email,
       u.name,
       u.role as platform_role
     FROM forge_ui.workspaces w
     JOIN forge_ui.users u ON w.owner_id = u.id
     WHERE w.id = $1`,
    [workspaceId],
  );

  const allMembers = owner ? [owner, ...members] : members;

  return jsonResponse({ data: allMembers });
}

// ── POST /api/workspaces/[id]/members — Invite member ──
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return errorResponse("Unauthorized", 401);
  }

  const { id: workspaceId } = await params;

  // Check ownership: only owner can invite members
  const workspace = await queryOne<{ id: string; owner_id: string }>(
    "SELECT id, owner_id FROM forge_ui.workspaces WHERE id = $1",
    [workspaceId],
  );

  if (!workspace) {
    return errorResponse("Workspace not found", 404);
  }

  const isOwner = workspace.owner_id === userId;
  const ownerMember = !isOwner
    ? await queryOne<{ role: string }>(
        "SELECT role FROM forge_ui.workspace_members WHERE workspace_id = $1 AND user_id = $2",
        [workspaceId, userId],
      )
    : null;

  if (!isOwner && ownerMember?.role !== "owner") {
    return errorResponse("Only workspace owners can invite members", 403);
  }

  let body: { email: string; role: MemberRole };
  try {
    body = await request.json();
  } catch {
    return errorResponse("Invalid JSON body", 400);
  }

  if (!body.email || typeof body.email !== "string") {
    return errorResponse("email is required", 400);
  }

  if (!body.role || typeof body.role !== "string") {
    return errorResponse("role is required", 400);
  }

  const validRoles: MemberRole[] = ["editor", "viewer"];
  if (!validRoles.includes(body.role)) {
    return errorResponse(`role must be one of: ${validRoles.join(", ")}`, 400);
  }

  const email = body.email.trim().toLowerCase();
  const role = body.role;

  // Find user by email
  const user = await queryOne<{ id: string }>(
    "SELECT id FROM forge_ui.users WHERE email = $1",
    [email],
  );

  if (!user) {
    return errorResponse("User not found. They must register first.", 404);
  }

  // Check if user is already a member
  const existingMember = await queryOne<{ workspace_id: string }>(
    "SELECT workspace_id FROM forge_ui.workspace_members WHERE workspace_id = $1 AND user_id = $2",
    [workspaceId, user.id],
  );

  if (existingMember) {
    return errorResponse("User is already a member", 409);
  }

  // Check if user is the owner (shouldn't happen, but guard)
  if (workspace.owner_id === user.id) {
    return errorResponse("User is the workspace owner", 400);
  }

  // Invite user
  await query(
    `INSERT INTO forge_ui.workspace_members (workspace_id, user_id, role, invited_at)
     VALUES ($1, $2, $3, NOW())`,
    [workspaceId, user.id, role],
  );

  // Log activity
  await query(
    `INSERT INTO forge_ui.workspace_activity (workspace_id, user_id, action, details)
     VALUES ($1, $2, 'member_invited', $3)`,
    [workspaceId, userId, JSON.stringify({ email, role })],
  );

  return jsonResponse({
    data: {
      workspace_id: workspaceId,
      user_id: user.id,
      role,
      invited_at: new Date().toISOString(),
      accepted_at: null,
    },
  });
}