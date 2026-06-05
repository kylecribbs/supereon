import { NextRequest } from "next/server";
import crypto from "crypto";
import { AIEngine, type AIEngineContext } from "@/lib/ai-engine";
import { ScrumEngine, type ScrumEngineContext } from "@/lib/scrum-engine";
import { parseSlashCommand, isSlashCommand } from "@/lib/slash-commands";
import type { AgentMode } from "@/lib/ai-tools";
import { queryOne } from "@/lib/db";
import type { Workspace } from "@/types";

// Allow up to 5 minutes for long AI responses
export const maxDuration = 300;
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface ChatStreamBody {
  message: string;
  agentSlug?: string;
  sessionId?: string;
  mode?: string; // "plan" | "ask" | "build"
}

/** Map client-side chat mode to engine AgentMode */
function resolveAgentMode(mode?: string): AgentMode | undefined {
  switch (mode) {
    case "plan": return "plan";
    case "ask": return "ask";
    case "build": return "code";
    default: return undefined;
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  // ── Auth ──
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return new Response(
      JSON.stringify({ error: "Unauthorized" }),
      { status: 401, headers: { "Content-Type": "application/json" } },
    );
  }

  const workspaceId = (await params).id;

  try {
    // ── Parse body ──
    const body = (await request.json()) as ChatStreamBody;
    const userMessage = body.message;
    if (!userMessage || typeof userMessage !== "string" || userMessage.trim().length === 0) {
      return new Response(
        JSON.stringify({ error: "Message is required and must be a non-empty string" }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }

    const agentSlug = body.agentSlug;
    const providedSessionId = body.sessionId;
    const agentMode = resolveAgentMode(body.mode);

    // ── Resolve workspace ──
    const workspace = await queryOne<Pick<Workspace, "slug" | "agent_url" | "agent_token">>(
      `SELECT slug, agent_url, agent_token FROM forge_ui.workspaces WHERE id = $1`,
      [workspaceId],
    );

    if (!workspace) {
      return new Response(
        JSON.stringify({ error: "Workspace not found" }),
        { status: 404, headers: { "Content-Type": "application/json" } },
      );
    }

    // ── Resolve session ID ──
    const sessionId = providedSessionId?.trim() || crypto.randomUUID();

    // ── Build AIEngine context ──
    const context: AIEngineContext = {
      workspaceId,
      sessionId,
      userId,
      workspaceSlug: workspace.slug,
      agentUrl: workspace.agent_url,
      agentToken: workspace.agent_token ?? undefined,
      mode: agentMode,
    };

    const engine = new AIEngine(context);

    // ── SSE stream ──
    const encoder = new TextEncoder();
    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();

    (async () => {
      try {
        // 1. Emit session ID
        await writer.write(
          encoder.encode(
            `event: session_id\ndata: ${JSON.stringify({ sessionId })}\n\n`,
          ),
        );

        // 2. Thinking indicator
        await writer.write(
          encoder.encode(
            `event: thinking\ndata: ${JSON.stringify({ message: "Thinking..." })}\n\n`,
          ),
        );

        // 3. Check for slash commands
        if (isSlashCommand(userMessage)) {
          const cmd = parseSlashCommand(userMessage);
          if (cmd && cmd.type !== "unknown") {
            // /plan — route to AI engine with plan-mode prompt
            if (cmd.type === "plan") {
              const planPrompt = cmd.description
                ? `I want to plan: ${cmd.description}\n\nCRITICAL PLAN MODE RULES:\n- You may make at most 1-2 list_files/read_file calls to understand the workspace.\n- Your VERY FIRST action after exploring should be to call ask_question.\n- Do NOT dump file contents or analysis as text.\n- Do NOT read every file. Scan quickly, then ask the user what they need.\n- Call ask_question NOW after a brief look.`
                : `I want to start planning a project.\n\nCRITICAL PLAN MODE RULES:\n- Make 1 quick list_files call, then IMMEDIATELY call ask_question.\n- Do NOT dump analysis. Ask the user what they want to build.`;

              for await (const event of engine.processMessage(planPrompt, agentSlug)) {
                await writer.write(
                  encoder.encode(
                    `event: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`,
                  ),
                );
              }
              await writer.close();
              return;
            }

            // /compact, /continue, /pause, /approve, /reject, /execute, etc.
            const scrumCtx: ScrumEngineContext = {
              workspaceId,
              sessionId,
              userId,
            };
            const scrumEngine = new ScrumEngine(scrumCtx);

            for await (const event of scrumEngine.handleSlashCommand(cmd)) {
              await writer.write(
                encoder.encode(
                  `event: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`,
                ),
              );
            }

            await writer.close();
            return;
          }
        }

        // 4. Normal message — process through AI engine
        for await (const event of engine.processMessage(userMessage, agentSlug)) {
          await writer.write(
            encoder.encode(
              `event: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`,
            ),
          );
        }

        await writer.close();
      } catch (err) {
        console.error("[chat/stream] AI engine error:", err);
        let userMessage = "Internal server error";
        if (err instanceof Error) {
          const raw = err.message;
          if (raw.includes("429") || raw.toLowerCase().includes("rate limit")) {
            userMessage = "The AI service is currently busy. Please wait a moment and try again.";
          } else if (raw.includes("ECONNREFUSED") || raw.includes("fetch failed")) {
            userMessage = "Could not reach the AI service. It may be temporarily unavailable.";
          } else {
            userMessage = raw.split("\n")[0]?.substring(0, 200) ?? "Internal server error";
          }
        }
        const errorPayload = { message: userMessage };
        try {
          await writer.write(
            encoder.encode(
              `event: error\ndata: ${JSON.stringify(errorPayload)}\n\n`,
            ),
          );
        } catch {
          // Writer may already be closed
        }
        try {
          await writer.close();
        } catch {
          // Ignore close errors
        }
      }
    })();

    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    console.error("[chat/stream] Failed to process message:", error);
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "Failed to process message",
      }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }
}
