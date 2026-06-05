import { isAdmin, getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { query } from "@/lib/db";
import type { Skill, CreateSkillInput } from "@/types";

export async function GET() {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const skills = await query<Skill>(
      "SELECT * FROM forge_ui.skills ORDER BY created_at DESC",
    );

    return jsonResponse({ skills });
  } catch (error) {
    console.error("[admin/skills] GET error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to list skills",
      500,
    );
  }
}

export async function POST(request: Request) {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const userId = await getCurrentUserId();
    if (!userId) {
      return errorResponse("Unauthorized", 401);
    }

    const body: CreateSkillInput = await request.json();

    if (!body.name || typeof body.name !== "string" || body.name.trim().length === 0) {
      return errorResponse("name is required", 400);
    }
    if (!body.slug || typeof body.slug !== "string" || body.slug.trim().length === 0) {
      return errorResponse("slug is required", 400);
    }

    const tools = body.tools ?? [];
    const scope = body.scope ?? "global";

    const [skill] = await query<Skill>(
      `INSERT INTO forge_ui.skills (name, slug, description, system_prompt, tools, scope, created_by)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
       RETURNING *`,
      [
        body.name.trim(),
        body.slug.trim(),
        body.description ?? null,
        body.system_prompt ?? null,
        JSON.stringify(tools),
        scope,
        userId,
      ],
    );

    if (!skill) {
      return errorResponse("Failed to create skill", 500);
    }

    return jsonResponse({ skill }, 201);
  } catch (error) {
    console.error("[admin/skills] POST error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to create skill",
      500,
    );
  }
}
