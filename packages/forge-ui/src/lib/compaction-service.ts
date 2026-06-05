import { query, queryOne, transaction } from "@/lib/db";
import { streamToProvider } from "@/lib/model-proxy";
import type { ChatCompletionOptions } from "@/lib/model-proxy";
import type { CompactionSummary, CompactionTrigger, ChatMessage } from "@/types";
import { agentRegistry } from "@/lib/agent-registry";

// ── Configuration ──

/**
 * Default context window size in tokens.
 * Used to determine the compaction threshold.
 * Can be overridden per agent via the `context_window` config key
 * on the orchestrator agent in forge_ui.agents.config.
 */
const DEFAULT_CONTEXT_WINDOW = 100_000;

/**
 * Compaction triggers automatically when total tokens in session messages
 * exceed this fraction of the effective context window.
 */
const TOKEN_THRESHOLD_RATIO = 0.8;

/**
 * Number of most recent non-system messages to preserve intact after compaction.
 * System messages are always preserved.
 */
const KEEP_RECENT_MESSAGES = 10;

/**
 * System prompt for the summarizer LLM call.
 * Instructs the model to produce a dense, context-preserving summary.
 */
const SUMMARIZER_SYSTEM_PROMPT = `You are a conversation summarizer for an AI coding assistant.
Your task is to produce a dense, structured summary of the conversation thread below so that
a subsequent AI session can continue the work without losing critical context.

Capture the following in your summary:
1. **Goal / Task** — What is the user trying to accomplish?
2. **Key Decisions** — Architecture choices, design patterns, tool selection, etc.
3. **Progress & State** — What has been done, what files were changed, what commands were run.
4. **Remaining Work** — What still needs to be done, any blockers or open questions.
5. **Important Details** — Errors encountered, configurations set, user preferences, data schemas.

Be concise but thorough. Omit small talk and redundant information.
The summary will be injected as a system message in future conversation turns.`;

/**
 * Limit for the summarizer response in tokens.
 */
const SUMMARIZER_MAX_TOKENS = 2048;

// ── Service ──

export class CompactionService {
  // ────────────────────────────────────────────────────────────────
  //  Token Estimation
  // ────────────────────────────────────────────────────────────────

  /**
   * Estimate the number of tokens in a list of messages using a simple
   * heuristic: ~4 characters per token. This is intentionally conservative
   * (OpenAI's actual tokenizer averages ~3.5–4.5 chars/token for English).
   *
   * Includes an overhead of 4 tokens per message for structural metadata
   * (role markers, etc.).
   */
  estimateTokens(messages: ChatMessage[]): number {
    let total = 0;
    for (const msg of messages) {
      // Base overhead per message (role + formatting)
      total += 4;
      // Content characters → tokens (~4 chars per token)
      if (msg.content) {
        total += Math.ceil(msg.content.length / 4);
      }
      // Tool call arguments add token cost
      if (msg.tool_calls) {
        for (const tc of msg.tool_calls) {
          total += Math.ceil(tc.function.name.length / 4);
          total += Math.ceil(tc.function.arguments.length / 4);
        }
      }
    }
    return total;
  }

  // ────────────────────────────────────────────────────────────────
  //  Context Window Resolution
  // ────────────────────────────────────────────────────────────────

  /**
   * Resolve the effective context window for the orchestrator agent.
   *
   * Priority order:
   * 1. `context_window` key in the orchestrator agent's `config` JSONB column
   * 2. `max_tokens` from the agent's model config (as a lower-bound signal)
   * 3. `DEFAULT_CONTEXT_WINDOW` (100K tokens)
   */
  private async resolveContextWindow(): Promise<number> {
    try {
      // Query the orchestrator agent's raw config to check for context_window
      const row = await queryOne<{ config: Record<string, unknown> }>(
        `SELECT config FROM forge_ui.agents WHERE slug = 'orchestrator'`,
      );

      if (row?.config) {
        const ctx = row.config.context_window;
        if (typeof ctx === "number" && ctx > 0) return ctx;

        // If max_tokens is set unusually high, treat as context window hint
        const maxTokens = row.config.max_tokens;
        if (typeof maxTokens === "number" && maxTokens > 8192) return maxTokens;
      }
    } catch {
      // Fall through to default
    }

    return DEFAULT_CONTEXT_WINDOW;
  }

  /**
   * Return the token threshold at which compaction triggers.
   * threshold = contextWindow * TOKEN_THRESHOLD_RATIO
   */
  private async getCompactionThreshold(): Promise<number> {
    const ctx = await this.resolveContextWindow();
    return Math.floor(ctx * TOKEN_THRESHOLD_RATIO);
  }

  // ────────────────────────────────────────────────────────────────
  //  Trigger Detection
  // ────────────────────────────────────────────────────────────────

  /**
   * Check whether a session has exceeded the token threshold and
   * should be compacted.
   *
   * @param sessionId - The session to check
   * @param contextWindow - The model's context window. If provided, used directly.
   *                        If omitted, resolved from DB config.
   */
  async shouldCompact(sessionId: string, contextWindow?: number): Promise<boolean> {
    const messages = await this.loadSessionMessages(sessionId);
    if (messages.length === 0) return false;

    const estimatedTokens = this.estimateTokens(messages);
    const threshold = contextWindow
      ? Math.floor(contextWindow * TOKEN_THRESHOLD_RATIO)
      : await this.getCompactionThreshold();

    return estimatedTokens >= threshold;
  }

  // ────────────────────────────────────────────────────────────────
  //  Compaction
  // ────────────────────────────────────────────────────────────────

  /**
   * Perform a compaction cycle for the given session.
   *
   * 1. Loads messages from the session's JSONB column.
   * 2. Separates older messages (to compact) from recent ones (to preserve).
   * 3. Calls the LLM summarizer to produce a summary of the older messages.
   * 4. Persists the summary to `forge_ui.compaction_summaries`.
   * 5. Updates the session's JSONB to keep only recent + system messages.
   * 6. Marks corresponding rows in `forge_ui.session_messages` as compacted.
   *
   * Returns the created `CompactionSummary`, or `null` if there is nothing
   * to compact (session missing, empty, or already minimal).
   */
  async compact(
    sessionId: string,
    trigger: CompactionTrigger,
  ): Promise<CompactionSummary | null> {
    // ── 1. Load current messages ──
    const messages = await this.loadSessionMessages(sessionId);
    if (messages.length === 0) return null;

    const tokensBefore = this.estimateTokens(messages);

    // ── 2. Determine compact / keep split ──
    const { compactMessages, keepMessages } = this.splitMessages(messages);
    if (compactMessages.length === 0) {
      return null; // Nothing to compact
    }

    // ── 3. Generate summary via LLM ──
    const summaryText = await this.callSummarizer(compactMessages);

    const tokensAfter = this.estimateTokens(keepMessages);

    // ── 4. Persist ──
    // Use a transaction for atomicity: insert summary, update session, mark rows
    const result = await transaction(async () => {
      // 4a. Insert compaction summary
      const summary = await queryOne<CompactionSummary>(
        `INSERT INTO forge_ui.compaction_summaries
           (session_id, summary, messages_compacted, tokens_before, tokens_after, trigger_reason)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          sessionId,
          summaryText,
          compactMessages.length,
          tokensBefore,
          tokensAfter,
          trigger,
        ],
      );
      if (!summary) throw new Error("Failed to insert compaction summary");

      // 4b. Update session messages JSONB
      await query(
        `UPDATE forge_ui.ai_sessions
         SET messages = $1::jsonb, updated_at = NOW()
         WHERE id = $2`,
        [JSON.stringify(keepMessages), sessionId],
      );

      // 4c. Mark session_messages rows as compacted (best-effort on existing rows)
      const msgRows = await query<{ id: string }>(
        `SELECT id FROM forge_ui.session_messages
         WHERE session_id = $1 AND is_compacted = false
         ORDER BY created_at ASC
         LIMIT $2`,
        [sessionId, compactMessages.length],
      );

      if (msgRows.length > 0) {
        const ids = msgRows.map((r) => r.id);
        await query(
          `UPDATE forge_ui.session_messages
           SET is_compacted = true
           WHERE id = ANY($1::uuid[])`,
          [ids],
        );
      }

      return summary;
    });

    return result;
  }

  // ────────────────────────────────────────────────────────────────
  //  Summary Retrieval
  // ────────────────────────────────────────────────────────────────

  /**
   * Retrieve all compaction summaries for a session, ordered oldest first.
   */
  async getSummaries(sessionId: string): Promise<CompactionSummary[]> {
    return query<CompactionSummary>(
      `SELECT * FROM forge_ui.compaction_summaries
       WHERE session_id = $1
       ORDER BY created_at ASC`,
      [sessionId],
    );
  }

  // ────────────────────────────────────────────────────────────────
  //  Context Reconstruction
  // ────────────────────────────────────────────────────────────────

  /**
   * Reconstruct the full conversational context for a session by prepending
   * compaction summaries (as system messages) to the remaining active messages.
   *
   * This is what should be loaded into the LLM context when resuming a session.
   */
  async buildCompactedContext(sessionId: string): Promise<ChatMessage[]> {
    // 1. Load all compaction summaries (oldest first)
    const summaries = await this.getSummaries(sessionId);

    // 2. Convert each summary into a system message for context injection
    const summaryMessages: ChatMessage[] = summaries.map((s) => ({
      role: "system",
      content: `[Compaction Summary — ${this.formatDate(s.created_at)}] ${s.summary}`,
    }));

    // 3. Load current (remaining) messages from the session JSONB
    const currentMessages = await this.loadSessionMessages(sessionId);

    // 4. Prepend summaries to active messages
    return [...summaryMessages, ...currentMessages];
  }

  // ────────────────────────────────────────────────────────────────
  //  Private Helpers
  // ────────────────────────────────────────────────────────────────

  /**
   * Load the messages JSONB array from the session.
   */
  private async loadSessionMessages(
    sessionId: string,
  ): Promise<ChatMessage[]> {
    const row = await queryOne<{ messages: ChatMessage[] }>(
      `SELECT messages FROM forge_ui.ai_sessions WHERE id = $1`,
      [sessionId],
    );
    return row?.messages ?? [];
  }

  /**
   * Split messages into those that should be compacted (older) and those
   * that should be preserved (system messages + last K messages).
   *
   * Returns `{ compactMessages, keepMessages }`.
   */
  private splitMessages(messages: ChatMessage[]): {
    compactMessages: ChatMessage[];
    keepMessages: ChatMessage[];
  } {
    if (messages.length === 0) {
      return { compactMessages: [], keepMessages: [] };
    }

    // Separate system messages (always kept)
    const systemMessages = messages.filter((m) => m.role === "system");
    const nonSystemMessages = messages.filter((m) => m.role !== "system");

    if (nonSystemMessages.length <= KEEP_RECENT_MESSAGES) {
      // Not enough non-system messages to compact
      return { compactMessages: [], keepMessages: messages };
    }

    // Keep the last K non-system messages
    const keepNonSystem = nonSystemMessages.slice(-KEEP_RECENT_MESSAGES);

    // Everything before that (excluding system) gets compacted
    const compactNonSystem = nonSystemMessages.slice(
      0,
      nonSystemMessages.length - KEEP_RECENT_MESSAGES,
    );

    return {
      compactMessages: compactNonSystem,
      keepMessages: [...systemMessages, ...keepNonSystem],
    };
  }

  /**
   * Call the configured LLM to produce a summary of the given messages.
   *
   * Uses the orchestrator agent's provider & model config.
   * Iterates the async generator from `streamToProvider` to collect the
   * full response non-streamingly.
   */
  private async callSummarizer(messages: ChatMessage[]): Promise<string> {
    const modelConfig = await agentRegistry.getAgentModelConfig("orchestrator");

    if (!modelConfig.provider) {
      throw new Error(
        "[CompactionService] No AI provider configured for orchestrator agent — cannot perform summarization. " +
          "Please configure an AI provider and assign it to the orchestrator agent.",
      );
    }

    // Build the summarization request
    const summarizerMessages: ChatMessage[] = [
      { role: "system", content: SUMMARIZER_SYSTEM_PROMPT },
      ...messages,
      {
        role: "user",
        content:
          "Please provide a concise structured summary of the above conversation, capturing all important context, decisions, and progress.",
      },
    ];

    const options: ChatCompletionOptions = {
      model: modelConfig.modelId,
      messages: summarizerMessages,
      temperature: 0.3,
      max_tokens: SUMMARIZER_MAX_TOKENS,
    };

    // Collect the full streaming response
    let fullContent = "";
    try {
      for await (const chunk of streamToProvider(modelConfig.provider, options)) {
        const delta = chunk.choices?.[0]?.delta?.content;
        if (delta) {
          fullContent += delta;
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(
        `[CompactionService] Summarizer LLM call failed: ${message}`,
      );
    }

    // If the model returned no content, provide a fallback so the compaction
    // still produces a usable summary rather than losing the messages.
    if (!fullContent.trim()) {
      return "[Compaction summary generation returned empty result. " +
        "The compacted messages are not recoverable — please review the session history.]";
    }

    return fullContent.trim();
  }

  /**
   * Format an ISO timestamp into a human-readable date string for display
   * in summary system messages.
   */
  private formatDate(iso: string): string {
    try {
      const d = new Date(iso);
      return d.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return iso;
    }
  }
}

/**
 * Singleton instance of the compaction service.
 * Import this wherever compaction logic is needed.
 */
export const compactionService = new CompactionService();
