import { isAdmin, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { query, queryOne } from "@/lib/db";
import type { Skill, UpdateSkillInput } from "@/types";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const { id } = await params;

    const skill = await queryOne<Skill>(
      "SELECT * FROM forge_ui.skills WHERE id = $1",
      [id],
    );

    if (!skill) {
      return errorResponse("Skill not found", 404);
    }

    return jsonResponse({ skill });
  } catch (error) {
    console.error("[admin/skills] GET by ID error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to get skill",
      500,
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const { id } = await params;

    // Verify skill exists
    const existing = await queryOne<Skill>(
      "SELECT * FROM forge_ui.skills WHERE id = $1",
      [id],
    );
    if (!existing) {
      return errorResponse("Skill not found", 404);
    }

    const body: UpdateSkillInput = await request.json();

    const sets: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    if (body.name !== undefined) {
      if (typeof body.name !== "string" || body.name.trim().length === 0) {
        return errorResponse("name cannot be empty", 400);
      }
      sets.push(`name = $${paramIndex++}`);
      values.push(body.name.trim());
    }
    if (body.slug !== undefined) {
      if (typeof body.slug !== "string" || body.slug.trim().length === 0) {
        return errorResponse("slug cannot be empty", 400);
      }
      sets.push(`slug = $${paramIndex++}`);
      values.push(body.slug.trim());
    }
    if (body.description !== undefined) {
      sets.push(`description = $${paramIndex++}`);
      values.push(body.description);
    }
    if (body.system_prompt !== undefined) {
      sets.push(`system_prompt = $${paramIndex++}`);
      values.push(body.system_prompt);
    }
    if (body.tools !== undefined) {
      const toolArr = Array.isArray(body.tools) ? body.tools : [];
      sets.push(`tools = $${paramIndex++}::jsonb`);
      values.push(JSON.stringify(toolArr));
    }
    if (body.scope !== undefined) {
      sets.push(`scope = $${paramIndex++}`);
      values.push(body.scope);
    }
    if (body.is_active !== undefined) {
      sets.push(`is_active = $${paramIndex++}`);
      values.push(body.is_active);
    }

    if (sets.length === 0) {
      return errorResponse("No fields to update", 400);
    }

    sets.push("updated_at = NOW()");
    values.push(id);

    const [skill] = await query<Skill>(
      `UPDATE forge_ui.skills SET ${sets.join(", ")} WHERE id = $${paramIndex} RETURNING *`,
      values,
    );

    if (!skill) {
      return errorResponse("Skill not found after update", 404);
    }

    return jsonResponse({ skill });
  } catch (error) {
    console.error("[admin/skills] PATCH error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to update skill",
      500,
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const { id } = await params;

    // Check is_builtin first
    const existing = await queryOne<{ id: string; is_builtin: boolean }>(
      "SELECT id, is_builtin FROM forge_ui.skills WHERE id = $1",
      [id],
    );
    if (!existing) {
      return errorResponse("Skill not found", 404);
    }
    if (existing.is_builtin) {
      return errorResponse("Cannot delete built-in skill", 403);
    }

    await query("DELETE FROM forge_ui.skills WHERE id = $1", [id]);

    return jsonResponse({ success: true });
  } catch (error) {
    console.error("[admin/skills] DELETE error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to delete skill",
      500,
    );
  }
}
