import { NextResponse } from "next/server";
import { listAgentMappings, updateAgentMapping } from "@/lib/settings";

export async function GET() {
  try {
    const mappings = await listAgentMappings();
    return NextResponse.json({ data: mappings });
  } catch (error) {
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Failed to list agent mappings" } },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    // Body: { mappings: [{ agent_name, ai_provider_id, model_id, system_prompt, config }] }
    if (!body.mappings || !Array.isArray(body.mappings)) {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Expected { mappings: [...] }" } },
        { status: 400 }
      );
    }

    const updated = [];
    for (const mapping of body.mappings) {
      const result = await updateAgentMapping(mapping.agent_name, {
        ai_provider_id: mapping.ai_provider_id,
        model_id: mapping.model_id,
        system_prompt: mapping.system_prompt,
        config: mapping.config,
      });
      if (result) updated.push(result);
    }

    return NextResponse.json({ data: updated });
  } catch (error) {
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Failed to update mappings" } },
      { status: 500 }
    );
  }
}
