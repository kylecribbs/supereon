import { isAdmin, getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { agentRegistry } from "@/lib/agent-registry";
import type { CreateAgentInput } from "@/types";
import type { NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  try {
    if (!(await isAdmin())) {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const { searchParams } = new URL(request.url);
    const mode = searchParams.get("mode") as "primary" | "subagent" | null;

    if (mode && mode !== "primary" && mode !== "subagent") {
      return errorResponse("mode must be 'primary' or 'subagent'", 400);
    }

    const agents = await agentRegistry.listAgents(mode ?? undefined);

    return jsonResponse({ agents });
  } catch (error) {
    console.error("[admin/agents] GET error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to list agents",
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

    const body: CreateAgentInput = await request.json();

    if (!body.name || typeof body.name !== "string" || body.name.trim().length === 0) {
      return errorResponse("name is required", 400);
    }
    if (!body.slug || typeof body.slug !== "string" || body.slug.trim().length === 0) {
      return errorResponse("slug is required", 400);
    }
    if (!body.system_prompt || typeof body.system_prompt !== "string") {
      return errorResponse("system_prompt is required", 400);
    }

    const agent = await agentRegistry.createAgent(body);

    return jsonResponse({ agent }, 201);
  } catch (error) {
    console.error("[admin/agents] POST error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to create agent",
      500,
    );
  }
}
