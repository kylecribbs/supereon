import { isAdmin, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { agentRegistry } from "@/lib/agent-registry";
import type { UpdateAgentInput } from "@/types";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const { id } = await params;

    const agent = await agentRegistry.getAgentById(id);
    if (!agent) {
      return errorResponse("Agent not found", 404);
    }

    return jsonResponse({ agent });
  } catch (error) {
    console.error("[admin/agents] GET by ID error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to get agent",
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

    // Look up agent by ID to get its slug
    const existing = await agentRegistry.getAgentById(id);
    if (!existing) {
      return errorResponse("Agent not found", 404);
    }

    const body: UpdateAgentInput = await request.json();

    const agent = await agentRegistry.updateAgent(existing.slug, body);
    if (!agent) {
      return errorResponse("Agent not found after update", 404);
    }

    return jsonResponse({ agent });
  } catch (error) {
    console.error("[admin/agents] PATCH error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to update agent",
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

    // Look up agent by ID to get its slug
    const existing = await agentRegistry.getAgentById(id);
    if (!existing) {
      return errorResponse("Agent not found", 404);
    }

    try {
      await agentRegistry.deleteAgent(existing.slug);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete agent";
      if (msg.includes("built-in")) {
        return errorResponse(msg, 403);
      }
      throw err;
    }

    return jsonResponse({ success: true });
  } catch (error) {
    console.error("[admin/agents] DELETE error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to delete agent",
      500,
    );
  }
}
