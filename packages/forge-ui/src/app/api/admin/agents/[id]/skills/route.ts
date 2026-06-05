import { isAdmin, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { agentRegistry } from "@/lib/agent-registry";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const { id } = await params;

    // Verify agent exists
    const agent = await agentRegistry.getAgentById(id);
    if (!agent) {
      return errorResponse("Agent not found", 404);
    }

    const skills = await agentRegistry.resolveAgentSkills(id);

    return jsonResponse({ skills });
  } catch (error) {
    console.error("[admin/agents/skills] GET error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to list agent skills",
      500,
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const { id } = await params;

    // Look up agent by ID to get current data
    const agent = await agentRegistry.getAgentById(id);
    if (!agent) {
      return errorResponse("Agent not found", 404);
    }

    const body: { skill_slugs: string[] } = await request.json();

    if (!Array.isArray(body.skill_slugs)) {
      return errorResponse("skill_slugs must be an array of strings", 400);
    }

    // Merge existing skill slugs with new ones
    const existingSlugs = (agent.skills ?? []).map((s) => s.slug);
    const mergedSlugs = [...new Set([...existingSlugs, ...body.skill_slugs])];

    const updated = await agentRegistry.updateAgent(agent.slug, {
      skill_slugs: mergedSlugs,
    });
    if (!updated) {
      return errorResponse("Agent not found after update", 404);
    }

    return jsonResponse({ agent: updated });
  } catch (error) {
    console.error("[admin/agents/skills] POST error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to link skills",
      500,
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const { id } = await params;

    // Look up agent by ID to get current data
    const agent = await agentRegistry.getAgentById(id);
    if (!agent) {
      return errorResponse("Agent not found", 404);
    }

    const body: { skill_slug: string } = await request.json();

    if (!body.skill_slug || typeof body.skill_slug !== "string") {
      return errorResponse("skill_slug is required", 400);
    }

    // Remove the skill from the agent's skill_slugs
    const existingSlugs = (agent.skills ?? []).map((s) => s.slug);
    const filteredSlugs = existingSlugs.filter((s) => s !== body.skill_slug);

    // Only update if the skill was actually present
    if (filteredSlugs.length === existingSlugs.length) {
      return errorResponse("Skill not linked to agent", 404);
    }

    const updated = await agentRegistry.updateAgent(agent.slug, {
      skill_slugs: filteredSlugs,
    });
    if (!updated) {
      return errorResponse("Agent not found after update", 404);
    }

    return jsonResponse({ agent: updated });
  } catch (error) {
    console.error("[admin/agents/skills] DELETE error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to unlink skill",
      500,
    );
  }
}
