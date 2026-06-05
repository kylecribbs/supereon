import { NextRequest } from "next/server";
import { queryOne } from "@/lib/db";
import { AIEngine } from "@/lib/ai-engine";

// Allow up to 5 minutes for long AI responses
export const maxDuration = 300;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; sid: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  }

  const { id, sid } = await params;

  try {
    // ── Validate session ──
    const session = await queryOne<{ id: string; workspace_id: string; user_id: string; status: string }>(
      `SELECT id, workspace_id, user_id, status
       FROM forge_ui.ai_sessions
       WHERE id = $1 AND workspace_id = $2`,
      [sid, id],
    );

    if (!session) {
      return new Response(JSON.stringify({ error: "Session not found" }), { status: 404 });
    }

    if (session.user_id !== userId) {
      return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 });
    }

    if (session.status !== "active") {
      return new Response(JSON.stringify({ error: "Session is not active" }), { status: 400 });
    }

    // ── Fetch workspace details ──
    const workspace = await queryOne<{ slug: string; agent_url: string | null; agent_token: string | null }>(
      `SELECT slug, agent_url, agent_token FROM forge_ui.workspaces WHERE id = $1`,
      [id],
    );

    if (!workspace) {
      return new Response(JSON.stringify({ error: "Workspace not found" }), { status: 404 });
    }

    // ── Parse request body ──
    const body = (await request.json()) as { content?: string; agent?: string };
    const userMessage = body.content;
    if (!userMessage) {
      return new Response(JSON.stringify({ error: "Message content is required" }), { status: 400 });
    }

    // ── Create AIEngine and process ──
    const engine = new AIEngine({
      workspaceId: id,
      sessionId: sid,
      userId,
      workspaceSlug: workspace.slug,
      agentUrl: workspace.agent_url,
      agentToken: workspace.agent_token ?? undefined,
    });

    const agentSlug = body.agent; // optional: override which agent to use

    // ── SSE stream ──
    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const event of engine.processMessage(userMessage, agentSlug)) {
            controller.enqueue(
              encoder.encode(`event: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`),
            );
          }
        } catch (err) {
          console.error("[chat] AI engine error:", err);
          controller.enqueue(
            encoder.encode(
              `event: error\ndata: ${JSON.stringify({ message: err instanceof Error ? err.message : "Internal error" })}\n\n`,
            ),
          );
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    console.error("[chat] Failed to process message:", error);
    return new Response(JSON.stringify({ error: "Failed to process message" }), { status: 500 });
  }
}
