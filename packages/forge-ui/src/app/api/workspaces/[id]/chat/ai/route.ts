import { NextRequest } from "next/server";
import { createOpenAI } from "@ai-sdk/openai";
import { streamText } from "ai";
import { query, queryOne } from "@/lib/db";
import { agentRegistry } from "@/lib/agent-registry";
import { parseSlashCommand } from "@/lib/slash-commands";
import { ScrumEngine, ScrumEngineContext } from "@/lib/scrum-engine";
import { createWorkspaceTools } from "@/lib/workspace-tools";
import type { OrchestratorEvent } from "@/types";

export const maxDuration = 300;
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Extract plain text from a message that may use the AI SDK v4 UIMessage
 * format ({ role, content: [{ type: "text", text: "..." }, ...] }) or the
 * legacy string format ({ role, content: "..." }).
 */
function extractMessageText(msg: { role: string; content: string | Array<{ type: string; text?: string }> }): string {
  if (typeof msg.content === "string") return msg.content;
  if (Array.isArray(msg.content)) {
    return msg.content
      .filter((p) => p.type === "text")
      .map((p) => p.text ?? "")
      .join("");
  }
  return String(msg.content ?? "");
}

/**
 * Format an OrchestratorEvent into a single human-readable line of text.
 */
function formatScrumEvent(event: OrchestratorEvent): string {
  switch (event.type) {
    case "scrum_update":
      return typeof event.data === "object" && event.data !== null && "message" in (event.data as any)
        ? (event.data as any).message
        : JSON.stringify(event.data);

    case "task_status": {
      const d = event.data as Record<string, unknown>;
      const taskId = d.taskId ?? d.id ?? "";
      const status = d.status ?? "";
      const message = d.message ?? "";
      return `Task ${taskId}: ${status}${message ? ` — ${message}` : ""}`;
    }

    case "error":
      return `Error: ${(event.data as any)?.message ?? JSON.stringify(event.data)}`;

    case "done":
      return (event.data as any)?.message ?? "Done.";

    default:
      return JSON.stringify(event.data ?? {});
  }
}

// ---------------------------------------------------------------------------
// POST handler
// ---------------------------------------------------------------------------

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const workspaceId = (await params).id;

  try {
    const body = (await request.json()) as {
      messages: Array<{ role: string; content: string | Array<{ type: string; text?: string }> }>;
      sessionId?: string;
      agentSlug?: string;
    };

    const {
      messages,
      sessionId: incomingSessionId,
      agentSlug = "orchestrator",
    } = body;

    if (!messages?.length) {
      return new Response(JSON.stringify({ error: "Messages required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // ------------------------------------------------------------------
    // 1. Session persistence
    // ------------------------------------------------------------------

    let sessionId = incomingSessionId;
    let sessionMessages: Array<{ role: string; content: string; timestamp?: string }> = [];

    if (sessionId) {
      // Load existing session
      const session = await queryOne<{ messages: Array<{ role: string; content: string; timestamp?: string }> }>(
        "SELECT messages FROM forge_ui.ai_sessions WHERE id = $1",
        [sessionId],
      );
      if (session) {
        sessionMessages = session.messages ?? [];
      } else {
        // Session not found — treat as brand-new session
        sessionId = undefined;
      }
    }

    if (!sessionId) {
      // Create a new session
      const newSession = await queryOne<{ id: string }>(
        `INSERT INTO forge_ui.ai_sessions (workspace_id, user_id, messages, status)
         VALUES ($1, $2, '[]'::jsonb, 'active')
         RETURNING id`,
        [workspaceId, userId],
      );
      if (!newSession) {
        return new Response(JSON.stringify({ error: "Failed to create session" }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        });
      }
      sessionId = newSession.id;
    }

    // ------------------------------------------------------------------
    // 2. Extract the latest user text (or slash-command description)
    // ------------------------------------------------------------------

    const lastMessage = messages[messages.length - 1]!;
    const rawUserText = extractMessageText(lastMessage);

    // ------------------------------------------------------------------
    // 3. Slash command detection
    // ------------------------------------------------------------------

    const parsed = parseSlashCommand(rawUserText);

    // --- 3a. Non-plan slash commands ── return JSON immediately ----------
    if (parsed && parsed.type !== "unknown" && parsed.type !== "plan") {
      const scrumCtx: ScrumEngineContext = {
        workspaceId,
        sessionId: sessionId!,
        userId,
      };
      const scrumEngine = new ScrumEngine(scrumCtx);

      const events: OrchestratorEvent[] = [];
      for await (const event of scrumEngine.handleSlashCommand(parsed)) {
        events.push(event);
      }

      const resultText = events.map(formatScrumEvent).filter(Boolean).join("\n");

      return new Response(JSON.stringify({ result: resultText, sessionId }), {
        headers: {
          "Content-Type": "application/json",
          "X-Session-Id": sessionId!,
        },
      });
    }

    // Determine the actual text to send to the LLM.
    // For /plan we use the extracted description; otherwise the raw user text.
    const llmUserText = parsed?.type === "plan" ? parsed.description : rawUserText;

    // ------------------------------------------------------------------
    // 4. Save user message to session (BEFORE calling streamText)
    // ------------------------------------------------------------------

    await query(
      `UPDATE forge_ui.ai_sessions SET messages = messages || $1::jsonb, updated_at = NOW() WHERE id = $2`,
      [
        JSON.stringify([{ role: "user", content: llmUserText, timestamp: new Date().toISOString() }]),
        sessionId,
      ],
    );
    await query(
      `INSERT INTO forge_ui.session_messages (session_id, role, content, metadata) VALUES ($1, $2, $3, $4::jsonb)`,
      [sessionId, "user", llmUserText, JSON.stringify({ timestamp: new Date().toISOString() })],
    );

    // ------------------------------------------------------------------
    // 5. Handle /plan: run scrum engine first (informational events)
    // ------------------------------------------------------------------

    if (parsed?.type === "plan") {
      const scrumCtx: ScrumEngineContext = {
        workspaceId,
        sessionId: sessionId!,
        userId,
      };
      const scrumEngine = new ScrumEngine(scrumCtx);
      // Yield events are informational — the actual board generation
      // happens via AI tool calls during the stream below.
      for await (const _event of scrumEngine.handleSlashCommand(parsed)) {
        // consume iterator
      }
    }

    // ------------------------------------------------------------------
    // 6. Build full message list for the LLM
    // ------------------------------------------------------------------

    const history: Array<{ role: "user" | "assistant" | "system"; content: string }> = sessionMessages.map((m) => ({
      role: m.role as "user" | "assistant" | "system",
      content: m.content,
    }));
    history.push({ role: "user", content: llmUserText });

    // ------------------------------------------------------------------
    // 7. Resolve workspace agent + AI provider config (parallel)
    // ------------------------------------------------------------------

    const [providerResult, workspaceRow] = await Promise.all([
      (async () => {
        let row = await queryOne<{
          provider_type: string;
          api_url: string;
          api_key_encrypted: string | null;
          model_id: string;
          config: Record<string, unknown>;
        }>(
          `SELECT p.provider_type, p.api_url, p.api_key_encrypted,
                  m.model_id, m.config
           FROM forge_ui.agent_model_mapping m
           JOIN forge_ui.ai_providers p ON p.id = m.ai_provider_id
           WHERE m.agent_name = $1`,
          [agentSlug === "orchestrator" ? "orchestrator" : agentSlug],
        );
        if (!row) {
          row = await queryOne<{
            provider_type: string;
            api_url: string;
            api_key_encrypted: string | null;
            model_id: string;
            config: Record<string, unknown>;
          }>(
            `SELECT p.provider_type, p.api_url, p.api_key_encrypted,
                    m.model_id, m.config
             FROM forge_ui.agent_model_mapping m
             JOIN forge_ui.ai_providers p ON p.id = m.ai_provider_id
             WHERE m.agent_name = 'orchestrator'`,
          );
        }
        return row;
      })(),
      queryOne<{ agent_url: string; agent_token: string | null }>(
        "SELECT agent_url, agent_token FROM forge_ui.workspaces WHERE id = $1",
        [workspaceId],
      ),
    ]);

    const configRow = providerResult;

    // ------------------------------------------------------------------
    // 8. System prompt (with workspace tool instructions)
    // ------------------------------------------------------------------

    let systemPrompt = (await agentRegistry.getAgentSystemPrompt(agentSlug)) ?? "";

    if (workspaceRow?.agent_url) {
      systemPrompt += `

## Workspace Tools

You have direct access to the user's workspace container. You can:
- **create_file**: Write or overwrite files
- **read_file**: Read file contents
- **list_files**: List directory contents
- **delete_file**: Remove files
- **run_command**: Execute shell commands (build, test, git, npm, etc.)

When the user asks you to create files, run commands, or modify code, USE THE TOOLS DIRECTLY. Do not just describe what to do — DO IT. For example:
- "Create a file called kyle.txt with hello" → use create_file tool
- "Run the tests" → use run_command tool
- "Show me the project structure" → use list_files tool

Always execute first, then explain what you did.`;
    }

    if (!configRow) {
      return new Response(JSON.stringify({ error: "No AI provider configured" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const agentConfig = (configRow.config ?? {}) as Record<string, unknown>;
    const modelId = (configRow.model_id ?? "gpt-4o").replace(/^openai\//, "");

    // Create OpenAI-compatible provider pointing to the configured endpoint
    const provider = createOpenAI({
      baseURL: configRow.api_url,
      apiKey:
        configRow.api_key_encrypted === "none"
          ? "unused"
          : (configRow.api_key_encrypted ?? "unused"),
    });

    // ------------------------------------------------------------------
    // 9. Create workspace tools (if workspace has an agent)
    // ------------------------------------------------------------------

    const workspaceTools = workspaceRow?.agent_url && workspaceRow?.agent_token
      ? createWorkspaceTools({
          agentUrl: workspaceRow.agent_url,
          agentToken: workspaceRow.agent_token,
        })
      : undefined;

    // ------------------------------------------------------------------
    // 10. Stream the AI response with tool calling
    // ------------------------------------------------------------------

    const streamOptions: Record<string, unknown> = {
      model: provider(modelId),
      system: systemPrompt || undefined,
      messages: history,
      temperature: (agentConfig.temperature as number) ?? 0.3,
      maxTokens: (agentConfig.max_tokens as number) ?? 4096,
      maxSteps: 10, // Allow multi-turn tool use loops
      onFinish: async ({ text }: { text: string }) => {
        // Persist assistant message to the session
        await query(
          `UPDATE forge_ui.ai_sessions SET messages = messages || $1::jsonb, updated_at = NOW() WHERE id = $2`,
          [
            JSON.stringify([
              { role: "assistant", content: text, timestamp: new Date().toISOString() },
            ]),
            sessionId,
          ],
        );
        await query(
          `INSERT INTO forge_ui.session_messages (session_id, role, content, metadata) VALUES ($1, $2, $3, $4::jsonb)`,
          [sessionId, "assistant", text, JSON.stringify({ timestamp: new Date().toISOString() })],
        );
      },
    };

    if (workspaceTools) {
      streamOptions.tools = workspaceTools;
    }

    const result = streamText(streamOptions as Parameters<typeof streamText>[0]);

    const streamResponse = result.toDataStreamResponse();

    // For newly created sessions, attach X-Session-Id header so the client
    // knows which session to use in subsequent requests.
    if (!incomingSessionId) {
      const newHeaders = new Headers(streamResponse.headers);
      newHeaders.set("X-Session-Id", sessionId);
      return new Response(streamResponse.body, {
        status: streamResponse.status,
        headers: newHeaders,
      });
    }

    return streamResponse;
  } catch (error) {
    console.error("[chat/ai] Error:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Failed" }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }
}
