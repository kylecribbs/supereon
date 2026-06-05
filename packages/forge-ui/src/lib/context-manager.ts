/**
 * Context Manager — 4-Layer Context System
 *
 * Builds efficient LLM context by layering messages in priority order:
 *   Layer 1: System prompt (cached by provider)
 *   Layer 2: Compaction summary (condensed history)
 *   Layer 3: Active window (last N raw messages)
 *   Layer 4: Current user message
 *
 * Also handles:
 *   - Token estimation per message
 *   - Post-consumption tool result compression
 *   - Self-healing: validates & truncates before sending
 *   - Context budget tracking
 */

import { query, queryOne } from "@/lib/db";
import { compactionService } from "@/lib/compaction-service";
import type { ChatMessage } from "@/types";

// ── Configuration ──

/** Max characters for a tool result before it gets compressed after consumption. */
const MAX_TOOL_RESULT_CHARS = 2000;

/** Number of recent messages to always keep raw (active window). */
const ACTIVE_WINDOW_SIZE = 15;

/** Hard cap on any single message's content length before sanitization truncates it. */
const MAX_SINGLE_MESSAGE_CHARS = 8000;

/** Max characters for tool call arguments before truncation. */
const MAX_TOOL_ARG_CHARS = 4000;

// ── Types ──

export interface ContextBudget {
  /** Estimated tokens in the system prompt */
  systemTokens: number;
  /** Estimated tokens in the compaction summary */
  summaryTokens: number;
  /** Estimated tokens in the active message window */
  activeTokens: number;
  /** Total estimated tokens that would be sent to the LLM */
  totalTokens: number;
  /** The model's context window size */
  contextWindow: number;
  /** Fraction of context window used (0–1) */
  usageRatio: number;
}

export interface BuiltContext {
  messages: ChatMessage[];
  budget: ContextBudget;
}

// ── Context Manager ──

export class ContextManager {
  /**
   * Estimate token count for a string.
   * Uses the standard ~4 chars/token heuristic.
   * For tool calls with JSON arguments, counts the serialized length.
   */
  static estimateTokens(text: string): number {
    if (!text) return 0;
    return Math.ceil(text.length / 4);
  }

  /**
   * Estimate tokens for a single ChatMessage, including tool calls.
   */
  static estimateMessageTokens(msg: ChatMessage): number {
    let total = ContextManager.estimateTokens(msg.content ?? "");

    if (msg.tool_calls) {
      for (const tc of msg.tool_calls) {
        total += ContextManager.estimateTokens(tc.function.name ?? "");
        total += ContextManager.estimateTokens(tc.function.arguments ?? "");
      }
    }

    // Role tag overhead
    total += 4;

    return total;
  }

  /**
   * Estimate total tokens across an array of messages.
   */
  static estimateArrayTokens(messages: ChatMessage[]): number {
    return messages.reduce(
      (sum, msg) => sum + ContextManager.estimateMessageTokens(msg),
      0,
    );
  }

  // ──────────────────────────────────────────────────────────────────
  //  Post-Consumption Tool Result Compression
  // ──────────────────────────────────────────────────────────────────

  /**
   * After the LLM has consumed tool results and produced its next response,
   * compress tool result messages that are larger than MAX_TOOL_RESULT_CHARS.
   *
   * This rewrites the session's messages in-place, replacing large tool
   * results with a short summary. The LLM already saw the full content —
   * it doesn't need it again on subsequent calls.
   *
   * Only compresses tool messages that are NOT in the most recent active
   * window (so the LLM still has fresh context for the current turn).
   */
  async compressConsumedToolResults(sessionId: string): Promise<number> {
    const session = await queryOne<{ messages: ChatMessage[] }>(
      `SELECT messages FROM forge_ui.ai_sessions WHERE id = $1`,
      [sessionId],
    );

    if (!session?.messages || session.messages.length === 0) return 0;

    const messages = session.messages;
    let compressed = 0;

    // Don't touch the most recent messages (active window)
    const cutoff = Math.max(0, messages.length - ACTIVE_WINDOW_SIZE);

    for (let i = 0; i < cutoff; i++) {
      const msg = messages[i];
      if (
        msg &&
        msg.role === "tool" &&
        typeof msg.content === "string" &&
        msg.content.length > MAX_TOOL_RESULT_CHARS
      ) {
        // Create a short summary
        const preview = msg.content.substring(0, 200);
        const lines = msg.content.split("\n").length;
        messages[i] = {
          ...msg,
          content: `[Compressed — ${lines} lines, ${msg.content.length} chars]\n${preview}\n[...]`,
        };
        compressed++;
      }
    }

    if (compressed > 0) {
      await query(
        `UPDATE forge_ui.ai_sessions SET messages = $1::jsonb, updated_at = NOW() WHERE id = $2`,
        [JSON.stringify(messages), sessionId],
      );
    }

    return compressed;
  }

  // ──────────────────────────────────────────────────────────────────
  //  Self-Healing Sanitizer
  // ──────────────────────────────────────────────────────────────────

  /**
   * Sanitize messages before sending to the LLM provider.
   *
   * - Truncates oversized tool results (> MAX_SINGLE_MESSAGE_CHARS)
   * - Truncates oversized tool call arguments (> MAX_TOOL_ARG_CHARS)
   * - Removes messages with empty/missing required fields
   * - Ensures valid JSON in tool call arguments
   *
   * This is the LAST line of defense before the provider call.
   * It must NEVER throw — if something is wrong, it silently fixes it.
   */
  sanitizeForProvider(messages: ChatMessage[]): ChatMessage[] {
    return messages
      .map((msg): ChatMessage | null => {
        // Skip messages with no content and no tool calls
        if (
          !msg.content &&
          !msg.tool_calls &&
          msg.role !== "system"
        ) {
          return null;
        }

        // Truncate oversized content
        let content = msg.content ?? "";
        if (content.length > MAX_SINGLE_MESSAGE_CHARS) {
          content =
            content.substring(0, MAX_SINGLE_MESSAGE_CHARS) +
            "\n\n[... content truncated to fit context ...]";
        }

        // Sanitize tool calls
        let toolCalls = msg.tool_calls;
        if (toolCalls) {
          toolCalls = toolCalls
            .map((tc) => {
              let args = tc.function.arguments ?? "{}";

              // Truncate oversized arguments
              if (args.length > MAX_TOOL_ARG_CHARS) {
                // Try to truncate gracefully — keep valid JSON if possible
                try {
                  const parsed = JSON.parse(args);
                  // If it's a file write, truncate the content field
                  if (
                    parsed.content &&
                    typeof parsed.content === "string" &&
                    parsed.content.length > MAX_TOOL_ARG_CHARS / 2
                  ) {
                    parsed.content =
                      parsed.content.substring(0, MAX_TOOL_ARG_CHARS / 2) +
                      "\n[... truncated ...]";
                    args = JSON.stringify(parsed);
                  } else {
                    args = args.substring(0, MAX_TOOL_ARG_CHARS) + "...}";
                  }
                } catch {
                  // Malformed JSON — replace with minimal valid object
                  args = JSON.stringify({
                    error: "original arguments were malformed and were truncated",
                  });
                }
              }

              return {
                ...tc,
                function: {
                  name: tc.function.name ?? "unknown",
                  arguments: args,
                },
              };
            })
            // Filter out tool calls with empty function names
            .filter((tc) => tc.function.name && tc.function.name !== "unknown");
        }

        // Drop tool calls array if empty after filtering
        if (toolCalls && toolCalls.length === 0) {
          toolCalls = undefined;
        }

        return {
          ...msg,
          content,
          tool_calls: toolCalls,
        };
      })
      .filter((msg): msg is ChatMessage => msg !== null);
  }

  // ──────────────────────────────────────────────────────────────────
  //  Context Builder
  // ──────────────────────────────────────────────────────────────────

  /**
   * Build the 4-layer context for an LLM call.
   *
   * @param sessionId - The session to load context for
   * @param systemPrompt - The system prompt (Layer 1)
   * @param contextWindow - The model's context window in tokens
   * @param currentUserMessage - The current user message (Layer 4)
   *
   * Returns the messages array and token budget info.
   */
  async buildContext(
    sessionId: string,
    systemPrompt: string,
    contextWindow: number,
    currentUserMessage?: ChatMessage,
  ): Promise<BuiltContext> {
    // Layer 1: System prompt
    const systemMsg: ChatMessage = {
      role: "system",
      content: systemPrompt,
    };
    const systemTokens = ContextManager.estimateMessageTokens(systemMsg);

    // Layer 2: Compaction summary
    const compactedContext =
      await compactionService.buildCompactedContext(sessionId);
    const summaryTokens = ContextManager.estimateArrayTokens(compactedContext);

    // Layer 3: Active window — load recent messages from session
    const recentMessages = await this.loadRecentMessages(
      sessionId,
      ACTIVE_WINDOW_SIZE,
    );

    // Layer 4: Current user message (if not already in recent messages)
    const activeMessages = currentUserMessage
      ? [...recentMessages, currentUserMessage]
      : recentMessages;

    const activeTokens = ContextManager.estimateArrayTokens(activeMessages);

    // Assemble full context
    const messages: ChatMessage[] = [
      systemMsg,
      ...compactedContext,
      ...activeMessages,
    ];

    // Sanitize before returning
    const sanitized = this.sanitizeForProvider(messages);

    // Recalculate tokens after sanitization (may have truncated)
    const actualTokens = ContextManager.estimateArrayTokens(sanitized);

    const budget: ContextBudget = {
      systemTokens,
      summaryTokens,
      activeTokens,
      totalTokens: actualTokens,
      contextWindow,
      usageRatio: Math.min(1, actualTokens / contextWindow),
    };

    return { messages: sanitized, budget };
  }

  /**
   * Load the N most recent non-system messages from a session.
   * Uses the normalized session_messages table for efficiency.
   */
  private async loadRecentMessages(
    sessionId: string,
    limit: number,
  ): Promise<ChatMessage[]> {
    try {
      const rows = await query<{
        role: string;
        content: string;
        tool_call_id: string | null;
        tool_calls: unknown;
      }>(
        `SELECT role, content, tool_call_id, tool_calls
         FROM forge_ui.session_messages
         WHERE session_id = $1 AND role != 'system'
         ORDER BY created_at DESC
         LIMIT $2`,
        [sessionId, limit],
      );

      // Reverse to chronological order (we queried DESC)
      return rows.reverse().map((row) => {
        const msg: ChatMessage = {
          role: row.role as ChatMessage["role"],
          content: row.content ?? "",
        };
        if (row.tool_call_id) {
          msg.tool_call_id = row.tool_call_id;
        }
        if (row.tool_calls) {
          msg.tool_calls = row.tool_calls as ChatMessage["tool_calls"];
        }
        return msg;
      });
    } catch {
      // Fallback: load from JSONB blob
      const session = await queryOne<{ messages: ChatMessage[] }>(
        `SELECT messages FROM forge_ui.ai_sessions WHERE id = $1`,
        [sessionId],
      );

      if (!session?.messages) return [];

      // Return last N non-system messages
      return session.messages
        .filter((m) => m.role !== "system")
        .slice(-limit);
    }
  }

  // ──────────────────────────────────────────────────────────────────
  //  Manual Compaction Trigger
  // ──────────────────────────────────────────────────────────────────

  /**
   * Force a compaction cycle immediately, regardless of token threshold.
   * Called when user types /compact.
   */
  async forceCompact(sessionId: string): Promise<{
    success: boolean;
    messagesCompacted: number;
    tokensBefore: number;
    tokensAfter: number;
  }> {
    try {
      const summary = await compactionService.compact(
        sessionId,
        "manual",
      );

      if (!summary) {
        return {
          success: true,
          messagesCompacted: 0,
          tokensBefore: 0,
          tokensAfter: 0,
        };
      }

      // Also compress any large tool results
      await this.compressConsumedToolResults(sessionId);

      return {
        success: true,
        messagesCompacted: summary.messages_compacted,
        tokensBefore: summary.tokens_before,
        tokensAfter: summary.tokens_after,
      };
    } catch (err) {
      console.error("[context-manager] Force compaction failed:", err);
      return {
        success: false,
        messagesCompacted: 0,
        tokensBefore: 0,
        tokensAfter: 0,
      };
    }
  }
}

// ── Singleton ──

export const contextManager = new ContextManager();
