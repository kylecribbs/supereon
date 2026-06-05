import { getCurrentUserRole, getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { query, queryOne } from "@/lib/db";

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: "admin" | "user";
  created_at: string;
  updated_at: string;
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const role = await getCurrentUserRole();
    if (role !== "admin") {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const { id } = await params;

    // Check user exists
    const existing = await queryOne<UserRow>(
      "SELECT id, email, name, role, created_at, updated_at FROM forge_ui.users WHERE id = $1",
      [id],
    );
    if (!existing) {
      return errorResponse("User not found", 404);
    }

    const body = await request.json();
    const { name, role: newRole } = body;

    const updates: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    if (name !== undefined) {
      if (typeof name !== "string" || name.trim().length === 0) {
        return errorResponse("Name cannot be empty", 400);
      }
      updates.push(`name = $${paramIndex++}`);
      values.push(name.trim());
    }

    if (newRole !== undefined) {
      if (newRole !== "admin" && newRole !== "user") {
        return errorResponse("Role must be 'admin' or 'user'", 400);
      }
      updates.push(`role = $${paramIndex++}`);
      values.push(newRole);
    }

    if (updates.length === 0) {
      return errorResponse("No fields to update", 400);
    }

    updates.push(`updated_at = NOW()`);
    values.push(id);

    const result = await queryOne<UserRow>(
      `UPDATE forge_ui.users SET ${updates.join(", ")} WHERE id = $${paramIndex}
       RETURNING id, email, name, role, created_at, updated_at`,
      values,
    );

    if (!result) {
      return errorResponse("User not found", 404);
    }

    return jsonResponse({ data: result });
  } catch (error) {
    console.error("[admin/users] PATCH error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to update user",
      500,
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const role = await getCurrentUserRole();
    if (role !== "admin") {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const currentUserId = await getCurrentUserId();
    const { id } = await params;

    if (id === currentUserId) {
      return errorResponse("You cannot delete your own account", 400);
    }

    // Check user exists
    const existing = await queryOne<{ id: string }>(
      "SELECT id FROM forge_ui.users WHERE id = $1",
      [id],
    );
    if (!existing) {
      return errorResponse("User not found", 404);
    }

    await query("DELETE FROM forge_ui.users WHERE id = $1", [id]);

    return jsonResponse({ data: { success: true } });
  } catch (error) {
    console.error("[admin/users] DELETE error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to delete user",
      500,
    );
  }
}
