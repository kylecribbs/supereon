import { query, queryOne } from "@/lib/db";
import { agentRegistry } from "@/lib/agent-registry";
import { subagentOrchestrator } from "@/lib/subagent-orchestrator";
import { streamToProvider } from "@/lib/model-proxy";
import { executeToolCall, type ToolExecutionContext } from "@/lib/tool-executor";
import { getToolDefinitions, getModeSystemPromptSuffix, type AgentMode } from "@/lib/ai-tools";
import { compactionService } from "@/lib/compaction-service";
import { memoryService } from "@/lib/memory-service";
import { particlesService } from "@/lib/particles-service";
import { stepExecutor } from "@/lib/step-executor";
import { contextManager, ContextManager } from "@/lib/context-manager";
import { scrumService } from "@/lib/scrum-service";
import { ScrumEngine } from "@/lib/scrum-engine";
import type {
  ChatMessage,
  ToolCall,
  AISession,
  OrchestratorEvent,
} from "@/types";

// ── Types ──

export interface AIEngineContext {
  workspaceId: string;
  sessionId: string;
  userId: string;
  workspaceSlug: string;
  agentUrl: string | null;
  agentToken?: string;
  mode?: AgentMode;
}

// ── AI Engine ──

export class AIEngine {
  private ctx: AIEngineContext;

  constructor(context: AIEngineContext) {
    this.ctx = context;
  }

  /**
   * Runtime prompt override — extends the agent's base prompt with v0.2 behavioral rules.
   * Only enhances the developer and orchestrator agents.
   */
  private getEnhancedSystemPrompt(agentName: string, basePrompt: string): string {
    if (agentName !== "developer" && agentName !== "orchestrator") {
      return basePrompt;
    }

    return `${basePrompt}

## Behavioral Rules (Runtime v0.2)

1. **Inspect before editing.** Always explore the workspace structure before making changes. Use \`list_files\`, \`find_files\`, \`grep\`, \`read_file\`, and \`git_status\` to understand the project.

2. **Make small targeted changes.** Prefer \`edit_file\` with search/replace over full file rewrites. Make incremental edits.

3. **Verify your work.** After making changes, run appropriate verification commands when available:
   - TypeScript/JavaScript: \`pnpm typecheck\`, \`pnpm test\`, \`pnpm build\`
   - Python: \`pytest\`, \`mypy .\`
   - General: \`npm test\`, \`npm run build\`
   - Detect the right commands by reading \`package.json\`, \`Makefile\`, \`pyproject.toml\`, or similar config files first.

4. **Handle errors gracefully.** If a command fails, read the error output, inspect the relevant files with \`grep\` and \`read_file\`, and attempt one reasonable fix. Do not give up after a single failure.

5. **Review before summarizing.** When you have made edits, use \`git_diff\` to review your changes before presenting the final answer.

6. **Ground your answers.** Your final answer must summarize:
   - Files changed (with paths)
   - Verification commands run and their results
   - Remaining issues or blockers

7. **Do not ask for file paths** when you can discover them yourself by inspecting the repo.

8. **Do not claim success** without checking files and, where practical, running verification.

9. **Avoid destructive commands.** Never run \`rm -rf /\`, force-push, drop databases, or similar. Prefer safe alternatives.

10. **Do not modify unrelated files.** Stay focused on the user's request.`;
  }

  /**
   * Process a user message through the agent platform.
   *
   * Orchestrates:
   *  1. Session load/create with compaction-aware context reconstruction
   *  2. Memory + resource context injection into system prompt
   *  3. Plan-mode detection & resumption
   *  4. Tool-use loop with compaction triggers
   *  5. Subagent spawning
   *
   * Yields OrchestratorEvents for SSE streaming.
   */
  async *processMessage(
    userMessage: string,
    agentSlug?: string,
  ): AsyncGenerator<OrchestratorEvent> {
    // ── 1. Load or create session ──
    await this.loadOrCreateSession();

    // ── 2. Persist user message ──
    const userMsg: ChatMessage = {
      role: "user",
      content: userMessage,
      timestamp: new Date().toISOString(),
    };
    await this.appendMessage(userMsg);

    // ── 3. Resolve agent ──
    const targetAgentSlug = agentSlug || "orchestrator";

    // ── 4-7. Parallel DB queries ──
    const [agent, modelConfig, agentTools, systemPrompt, resumablePlan] =
      await Promise.all([
        agentRegistry.getAgentBySlug(targetAgentSlug),
        agentRegistry.getAgentModelConfig(targetAgentSlug),
        agentRegistry.getAgentTools(targetAgentSlug),
        this.buildSystemPrompt(targetAgentSlug),
        particlesService.findResumablePlan(this.ctx.workspaceId),
      ]);

    if (!agent) {
      yield {
        type: "error",
        data: { message: `Agent "${targetAgentSlug}" not found` },
      };
      return;
    }

    if (!modelConfig?.provider) {
      yield {
        type: "error",
        data: { message: "No AI provider configured for this agent" },
      };
      return;
    }

    // ── 4b. Resolve tool definitions ──
    // When a mode is set (plan/ask/build), the MODE dictates available tools.
    // This ensures ask_question and write_plan_doc reach the LLM in plan mode
    // even if the agent's DB config doesn't list them.
    // Without a mode, fall back to agent's DB-configured tools.
    const toolDefs = this.ctx.mode
      ? getToolDefinitions(this.ctx.mode)
      : getToolDefinitions().filter((t) =>
          agentTools.includes(t.function.name),
        );

    // ── 8. Build 4-layer context via context manager ──
    // Compress old tool results before building context
    await contextManager.compressConsumedToolResults(this.ctx.sessionId);

    // Add plan context to the system prompt if resumable plan exists
    let fullSystemPrompt = systemPrompt;
    if (resumablePlan) {
      const resume = await particlesService.resumeFromLastCheckpoint(
        resumablePlan.id,
      );
      const planContext = this.buildPlanContextMessage(resume);
      if (planContext) {
        fullSystemPrompt += `\n\n${planContext.content}`;
        yield {
          type: "plan_update",
          data: {
            plan: resumablePlan,
            nextStep: resume.nextStep,
            progress: await particlesService.getPlanProgress(resumablePlan.id),
          },
        };
      }
    }

    // Build context: system prompt + compaction summary + recent messages + user message
    const { messages: allMessages, budget } = await contextManager.buildContext(
      this.ctx.sessionId,
      fullSystemPrompt,
      modelConfig.contextWindow,
    );

    // Emit context budget so UI can show usage
    yield {
      type: "context_update",
      data: {
        usedTokens: budget.totalTokens,
        maxTokens: budget.contextWindow,
        ratio: budget.usageRatio,
      },
    };

    // ── 9. Tool-use loop ──
    // In plan mode, limit iterations — AI should explore briefly then ask questions
    const isPlanMode = this.ctx.mode === "plan";
    const MAX_ITERATIONS = isPlanMode
      ? 6  // plan mode: explore (1-2 rounds) + ask_question + write_plan_doc
      : (agent.config.maxSteps as number) ?? modelConfig.maxSteps ?? 15;
    let planModeToolCallCount = 0;
    const toolContext: ToolExecutionContext = {
      workspaceId: this.ctx.workspaceId,
      userId: this.ctx.userId,
      workspaceSlug: this.ctx.workspaceSlug,
      agentUrl: this.ctx.agentUrl,
      agentToken: this.ctx.agentToken,
      mode: this.ctx.mode,
    };

    for (let round = 0; round < MAX_ITERATIONS; round++) {
      let assistantContent = "";
      let inThinkBlock = false;
      let pendingCloseTag = false;
      const toolCallAccum = new Map<
        number,
        {
          index: number;
          id?: string;
          type?: string;
          function: { name?: string; arguments: string };
        }
      >();

      // ── 9a-pre. Proactive compaction: check BEFORE each LLM call ──
      // Estimate tokens from allMessages and compact if we're near the limit.
      try {
        const shouldCompact = await compactionService.shouldCompact(
          this.ctx.sessionId,
          modelConfig.contextWindow,
        );
        if (shouldCompact) {
          const summary = await compactionService.compact(
            this.ctx.sessionId,
            "token_threshold",
          );
          if (summary) {
            yield {
              type: "compaction",
              data: {
                messagesCompacted: summary.messages_compacted,
                tokensBefore: summary.tokens_before,
                tokensAfter: summary.tokens_after,
              },
            };

            // Rebuild context after compaction
            const refreshedContext =
              await compactionService.buildCompactedContext(
                this.ctx.sessionId,
              );
            allMessages.length = 0;
            allMessages.push(
              { role: "system", content: systemPrompt },
              ...refreshedContext,
            );

            // Re-inject plan context if active
            const activePlan = await particlesService.findResumablePlan(
              this.ctx.workspaceId,
            );
            if (activePlan) {
              const planResume =
                await particlesService.resumeFromLastCheckpoint(
                  activePlan.id,
                );
              const planCtx = this.buildPlanContextMessage(planResume);
              if (planCtx) allMessages.push(planCtx);
            }
          }
        }
      } catch (compactErr) {
        // Compaction failure should never break the conversation.
        // Log and continue with whatever context we have.
        console.error("[ai-engine] Proactive compaction failed:", compactErr);
      }

      // ── 9a. Stream LLM response ──
      try {
        // Context manager already sanitized messages in buildContext().
        // The allMessages array is clean and token-budgeted.
        const stream = streamToProvider(
          {
            provider_type: modelConfig.provider.provider_type,
            api_url: modelConfig.provider.api_url,
            api_key_encrypted: modelConfig.provider.api_key_encrypted,
          },
          {
            model: modelConfig.modelId,
            messages: allMessages,
            tools: toolDefs,
            temperature: modelConfig.temperature,
            max_tokens: modelConfig.maxTokens,
          },
        );

        for await (const chunk of stream) {
          const delta = chunk.choices?.[0]?.delta;
          if (delta?.content) {
            assistantContent += delta.content;

            // Suppress <think ...> ... </think > blocks from being streamed to the UI.
            // Track state across chunks since tags may span multiple deltas.
            let raw = delta.content;
            let output = "";

            while (raw.length > 0) {
              if (inThinkBlock) {
                // Check for pending partial </think that was split across chunks
                if (pendingCloseTag) {
                  const closeIdx = raw.indexOf(">");
                  if (closeIdx === -1) {
                    // Still waiting for >, suppress this chunk
                    break;
                  }
                  // Found the >, we're out of the think block
                  pendingCloseTag = false;
                  inThinkBlock = false;
                  raw = raw.slice(closeIdx + 1);
                  continue;
                }
                const endIdx = raw.indexOf("</think");
                if (endIdx === -1) {
                  // Still inside think block, suppress all
                  break;
                }
                // Found closing tag — check for >
                const closeBracket = raw.indexOf(">", endIdx);
                if (closeBracket === -1) {
                  // Partial closing tag (e.g. "</think" without ">")
                  pendingCloseTag = true;
                  break;
                }
                inThinkBlock = false;
                raw = raw.slice(closeBracket + 1);
              } else {
                const startIdx = raw.indexOf("<think");
                if (startIdx === -1) {
                  // No think tag — emit everything
                  output += raw;
                  break;
                }
                // Emit content before the think tag
                output += raw.slice(0, startIdx);
                const closeBracket = raw.indexOf(">", startIdx);
                if (closeBracket === -1) {
                  // Partial opening tag — start suppressing
                  inThinkBlock = true;
                  break;
                }
                inThinkBlock = true;
                raw = raw.slice(closeBracket + 1);
              }
            }

            if (output) {
              yield { type: "token", data: { content: output } };
            }
          }
          if (delta?.tool_calls) {
            for (const tc of delta.tool_calls) {
              const existing = toolCallAccum.get(tc.index) || {
                index: tc.index,
                function: { arguments: "" },
              };
              if (tc.id) existing.id = tc.id;
              if (tc.type) existing.type = tc.type;
              if (tc.function?.name) existing.function.name = tc.function.name;
              if (tc.function?.arguments)
                existing.function.arguments += tc.function.arguments;
              toolCallAccum.set(tc.index, existing);
            }
          }
        }
      } catch (error) {
        // Graceful error handling — translate raw errors into user-friendly messages
        const userMessage = this.translateError(error);
        console.error("[ai-engine] LLM stream error:", error instanceof Error ? error.message : error);

        // Save whatever content was accumulated so far
        if (assistantContent) {
          const cleanContent = assistantContent
            .replace(/<think[^>]*>[\s\S]*?<\/think\s*>/g, "")
            .trim();
          if (cleanContent) {
            await this.appendMessage({
              role: "assistant",
              content: cleanContent,
              timestamp: new Date().toISOString(),
            });
          }
        }

        yield { type: "error", data: { message: userMessage } };
        // Don't return — yield a done so the client can recover and send again
        yield {
          type: "done",
          data: {
            message: `I encountered an issue: ${userMessage}. You can try again or rephrase your request.`,
            agent: agent.slug,
          },
        };
        return;
      }

      // ── 9b. Build tool calls from accumulated parts ──
      const toolCalls: ToolCall[] = Array.from(toolCallAccum.values())
        .sort((a, b) => a.index - b.index)
        .map((tc) => ({
          id: tc.id || `tc_${Date.now()}_${round}_${tc.index}`,
          type: "function" as const,
          function: {
            name: tc.function.name || "",
            arguments: tc.function.arguments,
          },
        }))
        .filter((tc) => tc.function.name);

      // Emit tool call events
      for (const tc of toolCalls) {
        yield { type: "tool_call", data: tc };
      }

      // ── 9c. No tool calls → finalize ──
      if (toolCalls.length === 0) {
        // Strip thinking tags from persisted content
        const cleanContent = assistantContent
          .replace(/<think[^>]*>[\s\S]*?<\/think\s*>/g, "")
          .trim();
        const assistantMsg: ChatMessage = {
          role: "assistant",
          content: cleanContent,
          timestamp: new Date().toISOString(),
        };
        await this.appendMessage(assistantMsg);

        // Check if response contains a question (for plan-mode UX)
        const isQuestion = this.detectQuestion(assistantContent);
        if (isQuestion) {
          yield {
            type: "question",
            data: { message: cleanContent },
          };
        }

        yield {
          type: "done",
          data: { message: cleanContent, agent: agent.slug },
        };

        // Post-response: compress consumed tool results + emit updated context
        await contextManager.compressConsumedToolResults(this.ctx.sessionId);
        await this.checkAndCompact("plan_step_done");

        // Emit updated context budget
        const postBudget = await this.estimateContextBudget(
          this.ctx.sessionId,
          fullSystemPrompt,
          modelConfig.contextWindow,
        );
        yield {
          type: "context_update",
          data: {
            usedTokens: postBudget.totalTokens,
            maxTokens: postBudget.contextWindow,
            ratio: postBudget.usageRatio,
          },
        };
        return;
      }

      // ── 9d. Save assistant message with tool calls ──
      const assistantMsg: ChatMessage = {
        role: "assistant",
        content: assistantContent,
        tool_calls: toolCalls,
        timestamp: new Date().toISOString(),
      };
      await this.appendMessage(assistantMsg);
      allMessages.push(assistantMsg);

      // ── 9e. Execute each tool call (with graceful error handling) ──
      for (const toolCall of toolCalls) {
        try {
          yield* this.executeToolCallWithEvents(
            toolCall,
            allMessages,
            toolContext,
          );
        } catch (toolErr) {
          const toolErrorMsg =
            toolErr instanceof Error ? toolErr.message : "Tool execution failed";
          console.error(`[ai-engine] Tool "${toolCall.function.name}" error:`, toolErrorMsg);

          // Instead of crashing, inject a tool error message so the LLM can recover
          const toolResultMsg: ChatMessage = {
            role: "tool",
            content: `Error executing ${toolCall.function.name}: ${toolErrorMsg}. Try a different approach or break the task into smaller steps.`,
            tool_call_id: toolCall.id,
            timestamp: new Date().toISOString(),
          };
          await this.appendMessage(toolResultMsg);
          allMessages.push(toolResultMsg);

          yield {
            type: "tool_result",
            data: {
              content: `⚠️ ${toolCall.function.name} failed: ${toolErrorMsg}`,
              tool_call_id: toolCall.id,
            },
          };
        }
      }

      // ── 9e2. Plan mode enforcement ──
      // After tool execution in plan mode, inject reminders to force ask_question
      if (isPlanMode) {
        planModeToolCallCount += toolCalls.length;

        // After 2+ tool calls, inject a forceful reminder
        if (planModeToolCallCount >= 2) {
          const reminder: ChatMessage = {
            role: "system",
            content:
              "[PLAN MODE ENFORCEMENT] You have made " + planModeToolCallCount + " tool call(s). " +
              "STOP EXPLORING. You MUST now call ask_question to gather requirements from the user. " +
              "Do NOT read more files. Do NOT write analysis text. " +
              "Call ask_question with a relevant question and 2-5 concrete options. " +
              "This is MANDATORY — your very next action must be ask_question.",
            timestamp: new Date().toISOString(),
          };
          // Don't persist this reminder — it's contextual for this conversation turn only
          allMessages.push(reminder);
        }
      }

      // ── 9f. Mid-loop compaction check ──
      // After every tool round, check if we're approaching the token limit
      try {
        const shouldCompact = await compactionService.shouldCompact(
          this.ctx.sessionId,
          modelConfig.contextWindow,
        );
        if (shouldCompact) {
          const summary = await compactionService.compact(
            this.ctx.sessionId,
            "token_threshold",
          );
          if (summary) {
            yield {
              type: "compaction",
              data: {
                messagesCompacted: summary.messages_compacted,
                tokensBefore: summary.tokens_before,
                tokensAfter: summary.tokens_after,
              },
            };

            // Rebuild context after compaction to free space
            const refreshedContext =
              await compactionService.buildCompactedContext(
                this.ctx.sessionId,
              );
            allMessages.length = 0;
            allMessages.push(
              { role: "system", content: systemPrompt },
              ...refreshedContext,
            );

            // Re-inject plan context if a resumable plan exists
            const activePlan = await particlesService.findResumablePlan(
              this.ctx.workspaceId,
            );
            if (activePlan) {
              const planResume =
                await particlesService.resumeFromLastCheckpoint(
                  activePlan.id,
                );
              const planCtx = this.buildPlanContextMessage(planResume);
              if (planCtx) {
                allMessages.push(planCtx);
              }
            }
          }
        }
      } catch (compactErr) {
        // Compaction failure should never break the conversation loop
        console.error("[ai-engine] Mid-loop compaction failed:", compactErr);
      }
    }

    // ── Max iterations reached ──
    yield {
      type: "done",
      data: { message: "Maximum tool iterations reached.", agent: agent.slug },
    };
  }

  // ── Session Management ──

  private async loadOrCreateSession(): Promise<AISession> {
    let session = await queryOne<AISession>(
      "SELECT * FROM forge_ui.ai_sessions WHERE id = $1",
      [this.ctx.sessionId],
    );

    if (!session) {
      const now = new Date().toISOString();
      session = (await queryOne<AISession>(
        `INSERT INTO forge_ui.ai_sessions (id, workspace_id, user_id, messages, tool_calls, status, created_at, updated_at)
         VALUES ($1, $2, $3, '[]'::jsonb, '[]'::jsonb, 'active', $4, $4)
         RETURNING *`,
        [this.ctx.sessionId, this.ctx.workspaceId, this.ctx.userId, now],
      )) as AISession;
    }

    return session;
  }

  private async appendMessage(message: ChatMessage): Promise<void> {
    // 1. Append to JSONB blob (fast reads for LLM context)
    await query(
      `UPDATE forge_ui.ai_sessions
       SET messages = messages || $1::jsonb, updated_at = NOW()
       WHERE id = $2`,
      [
        JSON.stringify([
          {
            role: message.role,
            content: message.content,
            timestamp: message.timestamp,
            tool_call_id: message.tool_call_id,
            tool_calls: message.tool_calls,
          },
        ]),
        this.ctx.sessionId,
      ],
    );

    // 2. Insert into normalized table (for efficient querying/pagination)
    await query(
      `INSERT INTO forge_ui.session_messages (session_id, role, content, tool_call_id, tool_calls, metadata)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)`,
      [
        this.ctx.sessionId,
        message.role,
        message.content,
        message.tool_call_id ?? null,
        message.tool_calls ? JSON.stringify(message.tool_calls) : null,
        JSON.stringify({ timestamp: message.timestamp }),
      ],
    );
  }

  // ── System Prompt Builder ──

  /**
   * Build the full system prompt by composing:
   * 1. Agent base prompt + skill prompts (from agent-registry) with v0.2 runtime enhancements
   * 2. Workspace memory context (from memory-service)
   * 3. Workspace resource context (from memory-service)
   */
  private async buildSystemPrompt(agentSlug: string): Promise<string> {
    const parts: string[] = [];

    // Agent base + skill prompts (with runtime v0.2 enhancement)
    const agentPrompt =
      await agentRegistry.getAgentSystemPrompt(agentSlug);
    if (agentPrompt) {
      parts.push(this.getEnhancedSystemPrompt(agentSlug, agentPrompt));
    }

    // Mode-specific system prompt suffix (plan/ask/build constraints)
    if (this.ctx.mode) {
      const modeSuffix = getModeSystemPromptSuffix(this.ctx.mode);
      if (modeSuffix) {
        parts.push(modeSuffix);
      }
    }

    // Workspace memory context
    const memoryContext = await memoryService.buildContextPrompt(
      this.ctx.workspaceId,
    );
    if (memoryContext) {
      parts.push(memoryContext);
    }

    // Workspace resource context
    const resourceContext = await memoryService.buildResourceContext(
      this.ctx.workspaceId,
    );
    if (resourceContext) {
      parts.push(resourceContext);
    }

    return parts.join("\n\n");
  }

  // ── Plan Context ──

  /**
   * Build a system message describing the current plan state for injection
   * into the conversation. This enables plan-mode resumption.
   */
  private buildPlanContextMessage(resume: {
    plan: { id: string; title: string; description: string | null };
    nextStep: {
      id: string;
      title: string;
      description: string | null;
      sort_order: number;
    } | null;
    completedSteps: Array<{
      title: string;
      result_summary: string | null;
      sort_order: number;
    }>;
  }): ChatMessage | null {
    if (!resume.nextStep) return null;

    const completedList = resume.completedSteps
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(
        (s, i) =>
          `${i + 1}. ${s.title}${s.result_summary ? ` — ${s.result_summary}` : ""}`,
      )
      .join("\n");

    const content = `## Active Plan: ${resume.plan.title}
${resume.plan.description ? `${resume.plan.description}\n` : ""}### Completed Steps
${completedList || "(none yet)"}

### Next Step (Step ${resume.completedSteps.length + 1})
**${resume.nextStep.title}**
${resume.nextStep.description || ""}

Continue executing from this step. Implement the step, then update the plan progress.`;

    return {
      role: "system",
      content,
      timestamp: new Date().toISOString(),
    };
  }

  // ── Tool Call Execution ──

  /**
   * Execute a single tool call, handling both subagent spawns and regular tools.
   * Handles memory_update tool calls by writing to the memory service.
   * Yields OrchestratorEvents for SSE streaming.
   */
  private async *executeToolCallWithEvents(
    toolCall: ToolCall,
    allMessages: ChatMessage[],
    toolContext: ToolExecutionContext,
  ): AsyncGenerator<OrchestratorEvent> {
    const toolName = toolCall.function.name;

    // ── Subagent spawn ──
    if (toolName === "spawn_subagent" || toolName === "delegate") {
      try {
        const args = JSON.parse(toolCall.function.arguments);
        const subagentSlug = args.agent || args.slug || "developer";
        const subagentPrompt = args.prompt || args.task || args.content;

        yield {
          type: "subagent_spawn",
          data: { agent: subagentSlug, prompt: subagentPrompt },
        };

        const subagentStream = subagentOrchestrator.spawn({
          sessionId: this.ctx.sessionId,
          agentSlug: subagentSlug,
          prompt: subagentPrompt,
          workspaceId: this.ctx.workspaceId,
          userId: this.ctx.userId,
          workspaceSlug: this.ctx.workspaceSlug,
          agentUrl: this.ctx.agentUrl,
          agentToken: this.ctx.agentToken,
        });

        for await (const event of subagentStream) {
          yield event;
        }

        const toolMessage: ChatMessage = {
          role: "tool",
          content: `Subagent "${subagentSlug}" completed the task.`,
          tool_call_id: toolCall.id,
          timestamp: new Date().toISOString(),
        };
        await this.appendMessage(toolMessage);
        allMessages.push(toolMessage);
        yield {
          type: "tool_result",
          data: {
            tool_call_id: toolCall.id,
            content: toolMessage.content,
          },
        };

        // Post-subagent compaction (natural breakpoint)
        await this.checkAndCompact("subagent_return");
      } catch (error) {
        const errorMsg =
          error instanceof Error ? error.message : "Subagent spawn failed";
        const toolMessage: ChatMessage = {
          role: "tool",
          content: `Error: ${errorMsg}`,
          tool_call_id: toolCall.id,
          timestamp: new Date().toISOString(),
        };
        await this.appendMessage(toolMessage);
        allMessages.push(toolMessage);
        yield {
          type: "tool_result",
          data: {
            tool_call_id: toolCall.id,
            content: toolMessage.content,
            error: true,
          },
        };
      }
      return;
    }

    // ── Ask question (structured Q&A for plan mode) ──
    if (toolName === "ask_question") {
      try {
        const args = JSON.parse(toolCall.function.arguments);
        const questionId = `q-${toolCall.id}`;

        // Emit the structured question event — the UI will render this in a sidebar
        yield {
          type: "question",
          data: {
            id: questionId,
            question: args.question,
            options: args.options ?? [],
            context: args.context,
            allowsCustom: true,
            toolCallId: toolCall.id,
          },
        };

        // Return a tool result so the AI knows the question was presented
        const content = `Question presented to user in interactive sidebar: "${args.question}". The user's answer will arrive in the next message. Stop generating and wait for their response.`;
        const toolMessage: ChatMessage = {
          role: "tool",
          content,
          tool_call_id: toolCall.id,
          timestamp: new Date().toISOString(),
        };
        await this.appendMessage(toolMessage);
        allMessages.push(toolMessage);

        yield {
          type: "tool_result",
          data: { tool_call_id: toolCall.id, content: "Question sent to user." },
        };
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : "ask_question failed";
        const toolMessage: ChatMessage = {
          role: "tool",
          content: `Error: ${errorMsg}`,
          tool_call_id: toolCall.id,
          timestamp: new Date().toISOString(),
        };
        await this.appendMessage(toolMessage);
        allMessages.push(toolMessage);
        yield {
          type: "tool_result",
          data: { tool_call_id: toolCall.id, content: `Error: ${errorMsg}`, error: true },
        };
      }
      return;
    }

    // ── Memory update ──
    if (toolName === "update_memory") {
      try {
        const args = JSON.parse(toolCall.function.arguments);
        const entries = Array.isArray(args.entries) ? args.entries : [args];
        const results = await memoryService.updateFromAI(
          this.ctx.workspaceId,
          entries.map(
            (e: { key: string; value: string; category?: string }) => ({
              key: e.key,
              value: e.value,
              category: e.category,
            }),
          ),
        );

        const content = `Memory updated: ${results.map((r) => r.key).join(", ")}`;
        const toolMessage: ChatMessage = {
          role: "tool",
          content,
          tool_call_id: toolCall.id,
          timestamp: new Date().toISOString(),
        };
        await this.appendMessage(toolMessage);
        allMessages.push(toolMessage);
        yield {
          type: "memory_update",
          data: { keys: results.map((r) => r.key) },
        };
        yield {
          type: "tool_result",
          data: { tool_call_id: toolCall.id, content },
        };
      } catch (error) {
        const errorMsg =
          error instanceof Error ? error.message : "Memory update failed";
        const toolMessage: ChatMessage = {
          role: "tool",
          content: `Error: ${errorMsg}`,
          tool_call_id: toolCall.id,
          timestamp: new Date().toISOString(),
        };
        await this.appendMessage(toolMessage);
        allMessages.push(toolMessage);
        yield {
          type: "tool_result",
          data: {
            tool_call_id: toolCall.id,
            content: `Error: ${errorMsg}`,
            error: true,
          },
        };
      }
      return;
    }

    // ── Create plan ──
    if (toolName === "create_plan") {
      try {
        const args = JSON.parse(toolCall.function.arguments);
        const plan = await particlesService.createPlan(
          this.ctx.workspaceId,
          {
            title: args.title,
            description: args.description,
            source: "ai",
            steps: (args.steps || []).map(
              (s: { title: string; description?: string; agent_slug?: string }, i: number) => ({
                title: s.title,
                description: s.description,
                agent_slug: s.agent_slug,
                sort_order: i,
              }),
            ),
          },
          this.ctx.userId,
          this.ctx.sessionId,
        );

        // Start the plan via the step executor
        const { currentStep, progress } = await stepExecutor.startPlan(plan.id);

        const content = `Plan "${plan.title}" created with ${(args.steps || []).length} steps.` +
          (currentStep ? ` First step: "${currentStep.title}"` : "");

        const toolMessage: ChatMessage = {
          role: "tool",
          content,
          tool_call_id: toolCall.id,
          timestamp: new Date().toISOString(),
        };
        await this.appendMessage(toolMessage);
        allMessages.push(toolMessage);

        // Emit plan_update so the UI shows the new plan
        yield {
          type: "plan_update",
          data: { plan, steps: plan.steps ?? [], progress },
        };
        yield {
          type: "tool_result",
          data: { tool_call_id: toolCall.id, content },
        };
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : "Plan creation failed";
        const toolMessage: ChatMessage = {
          role: "tool",
          content: `Error: ${errorMsg}`,
          tool_call_id: toolCall.id,
          timestamp: new Date().toISOString(),
        };
        await this.appendMessage(toolMessage);
        allMessages.push(toolMessage);
        yield {
          type: "tool_result",
          data: { tool_call_id: toolCall.id, content: `Error: ${errorMsg}`, error: true },
        };
      }
      return;
    }

    // ── Update plan step ──
    if (toolName === "update_plan_step") {
      try {
        const args = JSON.parse(toolCall.function.arguments);
        let events: import("@/types").OrchestratorEvent[] = [];

        if (args.status === "completed") {
          const result = await stepExecutor.completeStep(args.step_id, {
            summary: args.result_summary ?? "",
            fileChanges: args.file_changes,
          });
          events = result.events;

          const content = args.result_summary ?? "Step completed";
          const toolMessage: ChatMessage = {
            role: "tool",
            content,
            tool_call_id: toolCall.id,
            timestamp: new Date().toISOString(),
          };
          await this.appendMessage(toolMessage);
          allMessages.push(toolMessage);

          // Emit step_update and plan_update events
          for (const event of events) {
            yield event;
          }

          yield {
            type: "tool_result",
            data: { tool_call_id: toolCall.id, content },
          };
        } else if (args.status === "failed") {
          const result = await stepExecutor.failStep(
            args.step_id,
            args.result_summary ?? "Step failed",
          );
          events = result.events;

          const content = args.result_summary ?? "Step failed";
          const toolMessage: ChatMessage = {
            role: "tool",
            content: `Step failed: ${content}`,
            tool_call_id: toolCall.id,
            timestamp: new Date().toISOString(),
          };
          await this.appendMessage(toolMessage);
          allMessages.push(toolMessage);

          for (const event of events) {
            yield event;
          }

          yield {
            type: "tool_result",
            data: { tool_call_id: toolCall.id, content: `Step failed: ${content}` },
          };
        }
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : "Step update failed";
        const toolMessage: ChatMessage = {
          role: "tool",
          content: `Error: ${errorMsg}`,
          tool_call_id: toolCall.id,
          timestamp: new Date().toISOString(),
        };
        await this.appendMessage(toolMessage);
        allMessages.push(toolMessage);
        yield {
          type: "tool_result",
          data: { tool_call_id: toolCall.id, content: `Error: ${errorMsg}`, error: true },
        };
      }
      return;
    }

    // ── Create scrum board ──
    if (toolName === "create_scrum_board") {
      try {
        const args = JSON.parse(toolCall.function.arguments);
        const epicsInput = args.epics || [];
        const createdEpics: any[] = [];

        for (const epicInput of epicsInput) {
          const epic = await scrumService.createEpic(
            this.ctx.workspaceId,
            {
              title: epicInput.title,
              description: epicInput.description,
              status: "to_do",
            },
            this.ctx.userId,
            this.ctx.sessionId,
          );
          createdEpics.push(epic);

          if (epicInput.stories) {
            for (const storyInput of epicInput.stories) {
              const story = await scrumService.createStory(
                epic.id,
                this.ctx.workspaceId,
                {
                  title: storyInput.title,
                  description: storyInput.description,
                  status: "backlog",
                  agent_slug: storyInput.agent_slug || ScrumEngine.suggestAgent(storyInput.title, storyInput.description),
                },
                this.ctx.userId,
                this.ctx.sessionId,
              );

              if (storyInput.tasks) {
                for (const taskInput of storyInput.tasks) {
                  await scrumService.createTask(
                    story.id,
                    epic.id,
                    this.ctx.workspaceId,
                    {
                      title: taskInput.title,
                      description: taskInput.description,
                      status: "backlog",
                      agent_slug: taskInput.agent_slug || ScrumEngine.suggestAgent(taskInput.title, taskInput.description),
                      metadata: { depends_on_titles: taskInput.depends_on || [] },
                    },
                    this.ctx.userId,
                    this.ctx.sessionId,
                  );
                }
              }
            }
          }
        }

        const summary = await scrumService.getBoardSummary(this.ctx.workspaceId);
        const totalTasks = Object.values(summary.counts.tasks).reduce((a: number, b: number) => a + b, 0) as number;

        const content = `Scrum board created with ${createdEpics.length} epics and ${totalTasks} total tasks.`;

        const toolMessage: ChatMessage = {
          role: "tool",
          content,
          tool_call_id: toolCall.id,
          timestamp: new Date().toISOString(),
        };
        await this.appendMessage(toolMessage);
        allMessages.push(toolMessage);

        yield {
          type: "board_generated",
          data: {
            message: content,
            epics: createdEpics,
            summary,
          },
        };
        yield {
          type: "scrum_update",
          data: {
            activeTasks: [],
            focusedTask: null,
            message: content,
          },
        };
        yield {
          type: "tool_result",
          data: { tool_call_id: toolCall.id, content },
        };
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : "Scrum board creation failed";
        const toolMessage: ChatMessage = {
          role: "tool",
          content: `Error: ${errorMsg}`,
          tool_call_id: toolCall.id,
          timestamp: new Date().toISOString(),
        };
        await this.appendMessage(toolMessage);
        allMessages.push(toolMessage);
        yield {
          type: "tool_result",
          data: { tool_call_id: toolCall.id, content: `Error: ${errorMsg}`, error: true },
        };
      }
      return;
    }

    // ── Update scrum task ──
    if (toolName === "update_scrum_task") {
      try {
        const args = JSON.parse(toolCall.function.arguments);
        const updateData: any = {};
        if (args.status) updateData.status = args.status;
        if (args.result_summary) updateData.result_summary = args.result_summary;
        if (args.file_changes) updateData.file_changes = args.file_changes;
        if (args.output) updateData.output = args.output;

        const updated = await scrumService.updateTask(args.task_id, updateData);

        if (!updated) {
          throw new Error(`Task not found: ${args.task_id}`);
        }

        const content = args.result_summary ?? `Task "${updated.title}" updated to ${updated.status}`;

        const toolMessage: ChatMessage = {
          role: "tool",
          content,
          tool_call_id: toolCall.id,
          timestamp: new Date().toISOString(),
        };
        await this.appendMessage(toolMessage);
        allMessages.push(toolMessage);

        yield {
          type: "task_status",
          data: { ...updated, message: content },
        };
        yield {
          type: "tool_result",
          data: { tool_call_id: toolCall.id, content },
        };
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : "Task update failed";
        const toolMessage: ChatMessage = {
          role: "tool",
          content: `Error: ${errorMsg}`,
          tool_call_id: toolCall.id,
          timestamp: new Date().toISOString(),
        };
        await this.appendMessage(toolMessage);
        allMessages.push(toolMessage);
        yield {
          type: "tool_result",
          data: { tool_call_id: toolCall.id, content: `Error: ${errorMsg}`, error: true },
        };
      }
      return;
    }

    // ── Write plan document (.plan/ folder only, markdown only) ──
    if (toolName === "write_plan_doc") {
      try {
        const args = JSON.parse(toolCall.function.arguments);
        const rawPath = (args.path || "").trim();

        // Enforce path constraints
        if (!rawPath) {
          throw new Error("Path is required");
        }
        if (!rawPath.endsWith(".md")) {
          throw new Error("Plan documents must be .md files");
        }
        // Prevent path traversal — only allow simple relative paths within .plan/
        if (rawPath.includes("..") || rawPath.startsWith("/")) {
          throw new Error("Invalid path — must be relative to .plan/ folder");
        }

        const fullPath = `.plan/${rawPath}`;

        await executeToolCall(
          {
            id: toolCall.id,
            function: { name: "create_file", arguments: JSON.stringify({ path: fullPath, content: args.content }) },
          },
          toolContext,
        );

        const content = `Plan document written: ${fullPath}`;
        const toolMessage: ChatMessage = {
          role: "tool",
          content,
          tool_call_id: toolCall.id,
          timestamp: new Date().toISOString(),
        };
        await this.appendMessage(toolMessage);
        allMessages.push(toolMessage);

        yield {
          type: "tool_result",
          data: { tool_call_id: toolCall.id, content },
        };
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : "write_plan_doc failed";
        const toolMessage: ChatMessage = {
          role: "tool",
          content: `Error: ${errorMsg}`,
          tool_call_id: toolCall.id,
          timestamp: new Date().toISOString(),
        };
        await this.appendMessage(toolMessage);
        allMessages.push(toolMessage);
        yield {
          type: "tool_result",
          data: { tool_call_id: toolCall.id, content: `Error: ${errorMsg}`, error: true },
        };
      }
      return;
    }

    // ── Plan mode tool guard ──
    // In plan mode, only allow read-only tools + already-intercepted tools.
    // This is a safety net — the tool list already excludes write tools, but
    // we double-check here to prevent any bypass.
    if (this.ctx.mode === "plan") {
      const PLAN_ALLOWED_TOOLS = new Set([
        "read_file", "list_files", "find_files", "grep",
        "git_status", "git_diff", "git_log",
        "ask_question", "write_plan_doc", "update_memory",
      ]);
      if (!PLAN_ALLOWED_TOOLS.has(toolName)) {
        const toolMessage: ChatMessage = {
          role: "tool",
          content: `DENIED: Tool "${toolName}" is not allowed in Plan mode. You can only read files, ask questions, and write to the .plan/ folder.`,
          tool_call_id: toolCall.id,
          timestamp: new Date().toISOString(),
        };
        await this.appendMessage(toolMessage);
        allMessages.push(toolMessage);
        yield {
          type: "tool_result",
          data: { tool_call_id: toolCall.id, content: `⚠️ Denied in Plan mode`, error: true },
        };
        return;
      }
    }

    // ── Regular tool execution ──
    try {
      const result = await executeToolCall(
        { id: toolCall.id, function: toolCall.function },
        toolContext,
      );
      yield { type: "tool_result", data: result };

      const toolMessage: ChatMessage = {
        role: "tool",
        content: result.content,
        tool_call_id: result.tool_call_id,
        timestamp: new Date().toISOString(),
      };
      await this.appendMessage(toolMessage);
      allMessages.push(toolMessage);
    } catch (error) {
      const errorMsg =
        error instanceof Error ? error.message : "Tool execution failed";
      const toolMessage: ChatMessage = {
        role: "tool",
        content: `Error: ${errorMsg}`,
        tool_call_id: toolCall.id,
        timestamp: new Date().toISOString(),
      };
      await this.appendMessage(toolMessage);
      allMessages.push(toolMessage);
      yield {
        type: "tool_result",
        data: {
          tool_call_id: toolCall.id,
          content: `Error: ${errorMsg}`,
          error: true,
        },
      };
    }
  }

  // ── Helpers ──

  /**
   * Check if compaction is needed and perform it.
   */
  private async checkAndCompact(
    trigger: "token_threshold" | "plan_step_done" | "subagent_return",
  ): Promise<void> {
    try {
      const shouldCompact = await compactionService.shouldCompact(
        this.ctx.sessionId,
      );
      if (shouldCompact) {
        await compactionService.compact(this.ctx.sessionId, trigger);
      }
    } catch (err) {
      // Compaction failure should never break the main flow
      console.error("[ai-engine] Compaction check failed:", err);
    }
  }

  /**
   * Simple heuristic to detect if the assistant response is asking the user
   * a clarifying question (for plan-mode UX signal).
   */
  private detectQuestion(content: string): boolean {
    const trimmed = content.trim();
    // Check if content ends with a question mark
    if (trimmed.endsWith("?")) return true;
    // Check for question patterns
    const questionPatterns = [
      /\bshould i\b/i,
      /\bwould you like\b/i,
      /\bdo you want\b/i,
      /\bcan you clarify\b/i,
      /\bwhat (would|should|do|is|are)\b/i,
      /\bwhich\b.*\bprefer\b/i,
      /\bplease (confirm|let me know|tell me)\b/i,
    ];
    return questionPatterns.some((p) => p.test(trimmed));
  }

  /**
   * Sanitize messages before sending to the LLM provider.
   * Truncates oversized tool call arguments and tool results to prevent
   * JSON parse errors on the provider side.
   *
   * Max tool result: 4000 chars (roughly 1000 tokens)
   * Max tool call args: 4000 chars
   */
  /**
   * Quick context budget estimate without building full context.
   * Used for emitting context_update events after responses.
   */
  private async estimateContextBudget(
    sessionId: string,
    systemPrompt: string,
    contextWindow: number,
  ): Promise<{ totalTokens: number; contextWindow: number; usageRatio: number }> {
    try {
      const compacted =
        await compactionService.buildCompactedContext(sessionId);
      const systemTokens = ContextManager.estimateTokens(systemPrompt);
      const summaryTokens = ContextManager.estimateArrayTokens(compacted);

      // Quick estimate of recent messages from JSONB
      const session = await queryOne<{ messages: unknown[] }>(
        `SELECT messages FROM forge_ui.ai_sessions WHERE id = $1`,
        [sessionId],
      );
      const recentCount = Math.min(
        session?.messages?.length ?? 0,
        15,
      );
      const avgMsgTokens = 100; // conservative average
      const activeTokens = recentCount * avgMsgTokens;

      const totalTokens = systemTokens + summaryTokens + activeTokens;
      return {
        totalTokens,
        contextWindow,
        usageRatio: Math.min(1, totalTokens / contextWindow),
      };
    } catch {
      return { totalTokens: 0, contextWindow, usageRatio: 0 };
    }
  }

  /**
   * Translate raw errors into user-friendly messages.
   * Never expose internal details, stack traces, or raw provider JSON.
   */
  private translateError(error: unknown): string {
    if (!(error instanceof Error)) {
      return "An unexpected error occurred. Please try again.";
    }

    const msg = error.message;

    // Provider rate limits
    if (msg.includes("429") || msg.toLowerCase().includes("rate limit")) {
      return "The AI service is currently busy. Please wait a moment and try again.";
    }

    // Provider timeout
    if (msg.includes("504") || msg.toLowerCase().includes("timeout")) {
      return "The AI service took too long to respond. Try a shorter or simpler request.";
    }

    // Provider error (500, 502, etc.) — may contain JSON with parse errors
    if (msg.includes("Provider error")) {
      // Extract the specific sub-error if it's about tool call arguments
      if (msg.includes("parse error") || msg.includes("Failed to parse tool call")) {
        return "The request was too complex for the AI to process in one step. Try breaking it into smaller tasks.";
      }
      if (msg.includes("context_length_exceeded") || msg.includes("maximum context")) {
        return "The conversation is too long. I'll need to start a new session or compact the history.";
      }
      return "The AI service encountered an issue. Please try again.";
    }

    // Network errors
    if (msg.includes("ECONNREFUSED") || msg.includes("fetch failed")) {
      return "Could not reach the AI service. It may be temporarily unavailable.";
    }

    // Abort (user cancelled)
    if (msg.includes("AbortError") || error.name === "AbortError") {
      return "Request was cancelled.";
    }

    // Generic fallback — strip any JSON/stack trace noise
    const clean = msg.split("\n")[0]?.substring(0, 200) ?? "An unexpected error occurred";
    return clean || "An unexpected error occurred. Please try again.";
  }
}
