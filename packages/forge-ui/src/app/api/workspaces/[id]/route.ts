import { queryOne, query } from "@/lib/db";
import { getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import type { Workspace } from "@/types";

// ── GET /api/workspaces/[id] — Get workspace detail ──
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return errorResponse("Unauthorized", 401);
  }

  const { id } = await params;

  // Check access: user must be owner or member
  const workspace = await queryOne<Workspace>(
    `SELECT w.* FROM forge_ui.workspaces w
     LEFT JOIN forge_ui.workspace_members wm ON w.id = wm.workspace_id
     WHERE w.id = $1 AND (w.owner_id = $2 OR wm.user_id = $2)`,
    [id, userId],
  );

  if (!workspace) {
    return errorResponse("Workspace not found", 404);
  }

  return jsonResponse({ data: workspace });
}

// ── PATCH /api/workspaces/[id] — Update workspace ──
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return errorResponse("Unauthorized", 401);
  }

  const { id } = await params;

  // Check ownership: only owner can update
  const workspace = await queryOne<Workspace>(
    "SELECT id, owner_id FROM forge_ui.workspaces WHERE id = $1",
    [id],
  );

  if (!workspace) {
    return errorResponse("Workspace not found", 404);
  }

  if (workspace.owner_id !== userId) {
    return errorResponse("Only workspace owners can update workspace", 403);
  }

  let body: { name?: string; description?: string };
  try {
    body = await request.json();
  } catch {
    return errorResponse("Invalid JSON body", 400);
  }

  const updates: string[] = [];
  const values: unknown[] = [];
  let paramIndex = 1;

  if (body.name !== undefined && typeof body.name === "string") {
    const trimmedName = body.name.trim();
    if (trimmedName.length === 0) {
      return errorResponse("Name cannot be empty", 400);
    }
    updates.push(`name = $${paramIndex++}`);
    values.push(trimmedName);
  }

  if (body.description !== undefined && typeof body.description === "string") {
    updates.push(`description = $${paramIndex++}`);
    values.push(body.description.trim() || null);
  }

  if (updates.length === 0) {
    return jsonResponse({ data: workspace });
  }

  // Add updated_at and WHERE clause
  updates.push(`updated_at = NOW()`);
  values.push(id);

  const queryText = `
    UPDATE forge_ui.workspaces
    SET ${updates.join(", ")}
    WHERE id = $${values.length}
    RETURNING *
  `;

  const updated = await queryOne<Workspace>(queryText, values);

  if (!updated) {
    return errorResponse("Failed to update workspace", 500);
  }

  return jsonResponse({ data: updated });
}

// ── DELETE /api/workspaces/[id] — Soft delete workspace ──
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return errorResponse("Unauthorized", 401);
  }

  const { id } = await params;

  // Check ownership: only owner can delete
  const workspace = await queryOne<Workspace>(
    "SELECT id, owner_id FROM forge_ui.workspaces WHERE id = $1",
    [id],
  );

  if (!workspace) {
    return errorResponse("Workspace not found", 404);
  }

  if (workspace.owner_id !== userId) {
    return errorResponse("Only workspace owners can delete workspace", 403);
  }

  // Soft delete
  const deleted = await queryOne<Workspace>(
    `UPDATE forge_ui.workspaces SET status = 'deleted', updated_at = NOW() WHERE id = $1 RETURNING *`,
    [id],
  );

  if (!deleted) {
    return errorResponse("Failed to delete workspace", 500);
  }

  // Log activity
  await query(
    `INSERT INTO forge_ui.workspace_activity (workspace_id, user_id, action, details)
     VALUES ($1, $2, 'deleted', $3)`,
    [id, userId, JSON.stringify({})],
  );

  return jsonResponse({ data: deleted });
}