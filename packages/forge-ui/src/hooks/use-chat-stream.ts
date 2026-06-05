"use client";

import { useState, useCallback, useRef } from "react";
import type { ParticlePlan, ParticleStep, StepStatus, Task } from "@/types";
import type { ChatMode } from "@/lib/chat-modes";

// ── Public Types ──

export interface StreamMessage {
  id: string;
  role: "user" | "assistant" | "tool" | "system";
  content: string;
  toolCalls?: Array<{ name: string; arguments: string }>;
  toolCallId?: string;
  agentSlug?: string;
  mode?: ChatMode;
  timestamp: string;
}

export interface PlanState {
  plan: ParticlePlan | null;
  steps: ParticleStep[];
  progress: {
    total: number;
    completed: number;
    failed: number;
    pending: number;
    inProgress: number;
  } | null;
}

export interface ScrumState {
  focusedTask: Task | null;
  activeTasks: Task[];
}

export interface ContextState {
  usedTokens: number;
  maxTokens: number;
  ratio: number;
}

export interface PendingQuestion {
  id: string;
  question: string;
  options: string[];
  context?: string;
  allowsCustom: boolean;
  toolCallId?: string;
}

export interface UseChatStreamReturn {
  messages: StreamMessage[];
  streaming: boolean;
  error: string | null;
  sessionId: string | null;
  planState: PlanState;
  scrumState: ScrumState;
  contextState: ContextState;
  pendingQuestions: PendingQuestion[];
  chatMode: ChatMode;
  /** DOM ref for the live streaming element. Tokens write here directly. */
  streamingContentRef: React.MutableRefObject<HTMLDivElement | null>;
  /** ID of the message currently being streamed (for the component to match) */
  streamingMessageId: string | null;
  sendMessage: (message: string, options?: { mode?: ChatMode }) => Promise<void>;
  /** Abort the current streaming response and finalize what we have so far */
  stopStreaming: () => void;
  /** Remove a pending question (e.g. user dismissed it) */
  dismissQuestion: (questionId: string) => void;
  /** Switch chat mode (plan/ask/build) */
  setChatMode: (mode: ChatMode) => void;
  clearError: () => void;
  loadSession: (sessionId: string) => Promise<void>;
  resetSession: () => void;
}

// ── Helpers ──

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function computeProgress(
  steps: ParticleStep[]
): PlanState["progress"] {
  if (steps.length === 0) return null;
  return {
    total: steps.length,
    completed: steps.filter((s) => s.status === "completed").length,
    failed: steps.filter((s) => s.status === "failed").length,
    pending: steps.filter((s) => s.status === "pending").length,
    inProgress: steps.filter((s) => s.status === "in_progress").length,
  };
}

function nowISO(): string {
  return new Date().toISOString();
}

// ── Hook ──

export function useChatStream(workspaceId: string): UseChatStreamReturn {
  // ── State ──
  const [messages, setMessages] = useState<StreamMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [planState, setPlanState] = useState<PlanState>({
    plan: null,
    steps: [],
    progress: null,
  });
  const [scrumState, setScrumState] = useState<ScrumState>({
    focusedTask: null,
    activeTasks: [],
  });
  const [contextState, setContextState] = useState<ContextState>({
    usedTokens: 0,
    maxTokens: 128000,
    ratio: 0,
  });
  const [pendingQuestions, setPendingQuestions] = useState<PendingQuestion[]>([]);
  const [chatMode, setChatModeState] = useState<ChatMode>("build");

  // ── Refs (avoid stale closures in streaming loop) ──
  const streamingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const scrumStateRef = useRef<ScrumState>({ focusedTask: null, activeTasks: [] });
  scrumStateRef.current = scrumState;
  const chatModeRef = useRef<ChatMode>("build");
  chatModeRef.current = chatMode;

  /**
   * DOM ref for the live streaming content element.
   * During streaming, tokens write directly here (no React state).
   * On stream end, content is committed to React state.
   */
  const streamingContentRef = useRef<HTMLDivElement | null>(null);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);

  // Accumulator for the current in-flight assistant response.
  // Used to track content/toolCalls, but NOT flushed to React state during streaming.
  // Only committed on finalize.
  const assistantAccum = useRef<{
    id: string;
    content: string;
    toolCalls: Array<{ name: string; arguments: string }>;
    timestamp: string;
    agentSlug?: string;
    mode?: ChatMode;
  } | null>(null);

  // Raw stream content accumulator for think-tag filtering during streaming.
  // Tokens are appended here, then think tags are stripped before writing to DOM.
  const rawStreamContent = useRef("");

  // ── Synced streaming setter ──
  const setStreamingState = useCallback((v: boolean) => {
    streamingRef.current = v;
    setStreaming(v);
  }, []);

  // ── computeProgress ref (stable reference) ──
  const computeProgressRef = useRef(computeProgress);
  computeProgressRef.current = computeProgress;

  // ── Clear error ──
  const clearError = useCallback(() => setError(null), []);

  // ── Reset session state for a new conversation ──
  const resetSession = useCallback(() => {
    sessionIdRef.current = null;
    setSessionId(null);
    setMessages([]);
    setPlanState({ plan: null, steps: [], progress: null });
    setScrumState({ focusedTask: null, activeTasks: [] });
    setPendingQuestions([]);
    setError(null);
    assistantAccum.current = null;
  }, []);

  // ── Load an existing session ──
  const loadSession = useCallback(
    async (sessionIdToLoad: string) => {
      try {
        setError(null);
        setStreamingState(true);

        const res = await fetch(
          `/api/workspaces/${workspaceId}/sessions/${sessionIdToLoad}`
        );

        if (!res.ok) {
          const body = await res.text().catch(() => "");
          throw new Error(
            body || `Failed to load session: HTTP ${res.status}`
          );
        }

        const json = await res.json();
        const session = json.session ?? json.data ?? json;
        const rawMessages: unknown[] = session.messages ?? [];

        const loaded: StreamMessage[] = rawMessages.map(
          (msg: any, i: number) => {
            const tc = msg.tool_calls ?? msg.toolCalls;
            return {
              id: msg.id ?? `${sessionIdToLoad}-msg-${i}`,
              role: msg.role ?? "assistant",
              content: msg.content ?? "",
              toolCalls: tc
                ? (
                    Array.isArray(tc)
                      ? tc
                      : [tc]
                  ).map((t: any) => ({
                    name: t.function?.name ?? t.name ?? "",
                    arguments: t.function?.arguments ?? t.arguments ?? "",
                  }))
                : undefined,
              toolCallId: msg.tool_call_id ?? msg.toolCallId ?? undefined,
              agentSlug: msg.agent_slug ?? msg.agentSlug ?? undefined,
              timestamp:
                msg.timestamp ?? msg.created_at ?? msg.createdAt ?? nowISO(),
            };
          }
        );

        setMessages(loaded);
        sessionIdRef.current = sessionIdToLoad;
        setSessionId(sessionIdToLoad);

        // Restore plan state if the session carries one
        const plan = (session.plan ?? session.particlePlan) as
          | ParticlePlan
          | undefined;
        if (plan) {
          const steps = plan.steps ?? [];
          setPlanState({
            plan,
            steps,
            progress: computeProgressRef.current(steps),
          });
        }
      } catch (err: any) {
        setError(err?.message ?? "Failed to load session");
      } finally {
        setStreamingState(false);
      }
    },
    [workspaceId, setStreamingState]
  );

  // ── Send a message and consume the SSE stream ──
  const sendMessage = useCallback(
    async (message: string, options?: { mode?: ChatMode }) => {
      // Prevent concurrent streams — abort any in-flight request
      if (streamingRef.current) {
        abortRef.current?.abort();
        // Wait a tick for the abort to settle
        await new Promise((r) => setTimeout(r, 50));
      }

      setError(null);
      assistantAccum.current = null;
      rawStreamContent.current = "";
      // Mark as streaming BEFORE the guard so the spinner shows
      setStreamingState(true);

      const effectiveMode = options?.mode ?? chatMode;
      if (options?.mode) {
        setChatModeState(options.mode);
      }

      // Optimistically add the user message
      const userMsg: StreamMessage = {
        id: generateId(),
        role: "user",
        content: message,
        mode: effectiveMode,
        timestamp: nowISO(),
      };
      setMessages((prev) => [...prev, userMsg]);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch(
          `/api/workspaces/${workspaceId}/chat/stream`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              message,
              sessionId: sessionIdRef.current,
              agentSlug: "orchestrator",
              mode: effectiveMode,
            }),
            signal: controller.signal,
          }
        );

        if (!res.ok) {
          const errBody = await res.text().catch(() => "");
          throw new Error(errBody || `HTTP ${res.status}`);
        }

        const reader = res.body!.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let currentEvent = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          // Keep the last (possibly incomplete) line in the buffer
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            const trimmed = line.trim();

            if (trimmed.startsWith("event: ")) {
              currentEvent = trimmed.slice(7).trim();
            } else if (trimmed.startsWith("data: ")) {
              const payload = trimmed.slice(6).trim();
              if (!payload) continue;

              try {
                const data = JSON.parse(payload);
                _handleServerEvent(currentEvent, data);

                // After a token event, yield to the browser so it can
                // paint the new text before processing the next token.
                // This prevents "chunking" where multiple tokens from
                // a single network read all appear at once.
                if (currentEvent === "token") {
                  await new Promise<void>((r) => requestAnimationFrame(() => r()));
                }
              } catch {
                console.warn(
                  `[useChatStream] Failed to parse SSE data for event "${currentEvent}":`,
                  payload
                );
              }
            }
          }
        }

        // Stream ended — finalize any pending assistant message
        finalizeAssistant();
      } catch (err: any) {
        if (err.name !== "AbortError") {
          setError(err?.message ?? "Stream connection failed");
        }
      } finally {
        setStreamingState(false);
        abortRef.current = null;
        assistantAccum.current = null;
      }
    },
    [workspaceId, setStreamingState, chatMode]
  );

  // ── Finalise: commit accumulated content to React state ──
  function finalizeAssistant(): void {
    const acc = assistantAccum.current;
    if (!acc) return;
    // Strip any think tags that slipped through (safety net)
    const cleanContent = acc.content
      .replace(/<think[^>]*>[\s\S]*?<\/think\s*>/g, "")
      .replace(/<think[^>]*>[\s\S]*$/g, "") // unclosed think tags
      .trim();
    // Clear the streaming ref FIRST so the old DOM element stops receiving writes
    // before React re-renders with the finalized content.
    streamingContentRef.current = null;
    rawStreamContent.current = "";
    setMessages((prev) => {
      const idx = prev.findIndex((m) => m.id === acc.id);
      if (idx === -1) return prev;
      const updated = prev.slice();
      updated[idx] = {
        id: acc.id,
        role: "assistant",
        content: cleanContent,
        toolCalls: acc.toolCalls.length > 0 ? acc.toolCalls : undefined,
        agentSlug: acc.agentSlug,
        mode: acc.mode,
        timestamp: acc.timestamp,
      };
      return updated;
    });
    assistantAccum.current = null;
    setStreamingMessageId(null);
  }

  // ── Write tokens to DOM with think-tag filtering ──
  function writeTokenToDOM(token: string): void {
    const el = streamingContentRef.current;
    if (!el) return;

    // Accumulate raw content
    rawStreamContent.current += token;

    // Strip complete <think>...</think> blocks
    let clean = rawStreamContent.current.replace(/<think[^>]*>[\s\S]*?<\/think\s*>/g, "");

    // Handle unclosed <think> at the end — truncate until we get the closing tag
    const lastOpen = clean.lastIndexOf("<think");
    if (lastOpen >= 0) {
      const afterTag = clean.slice(lastOpen);
      // Check if the closing > of the opening tag is present
      const closeBracketIdx = afterTag.indexOf(">");
      if (closeBracketIdx === -1) {
        // Partial opening tag like "<thi" — hide from this point
        clean = clean.slice(0, lastOpen);
      } else {
        // Opening tag is complete but no closing </think> yet — we're inside
        const afterOpenTag = afterTag.slice(closeBracketIdx + 1);
        const closeIdx = afterOpenTag.indexOf("</think");
        if (closeIdx === -1) {
          // Still inside think block — hide from opening tag
          clean = clean.slice(0, lastOpen);
        } else {
          // Closing tag found — strip the whole block (the regex above should have caught this,
          // but just in case of edge cases with whitespace)
          clean = clean.slice(0, lastOpen) + afterOpenTag.slice(closeIdx).replace(/^<\/think\s*>/, "");
        }
      }
    }

    el.textContent = clean;
  }

  // ── Ensure a fresh assistant accumulator exists ──
  function ensureAssistant(
    overrides?: Partial<{ timestamp: string; agentSlug: string }>
  ): void {
    if (assistantAccum.current) return;
    rawStreamContent.current = ""; // reset think-tag filter buffer
    const id = generateId();
    const acc = {
      id,
      content: "",
      toolCalls: [],
      timestamp: overrides?.timestamp ?? nowISO(),
      agentSlug: overrides?.agentSlug,
      mode: chatModeRef.current,
    };
    assistantAccum.current = acc;

    // Add a placeholder message to React state (empty content, will be filled on finalize)
    const msg: StreamMessage = {
      id: acc.id,
      role: "assistant",
      content: "",
      toolCalls: undefined,
      agentSlug: acc.agentSlug,
      mode: acc.mode,
      timestamp: acc.timestamp,
    };
    setMessages((prev) => [...prev, msg]);
    setStreamingMessageId(acc.id);
  }

  // ── Single event dispatcher ──
  function _handleServerEvent(eventType: string, data: any): void {
      switch (eventType) {
        // ── Session lifecycle ──
        case "session_id": {
          const sid: string =
            data.sessionId ?? data.session_id ?? data.id ?? "";
          if (sid) {
            sessionIdRef.current = sid;
            setSessionId(sid);
          }
          break;
        }

        // ── Thinking indicator ──
        case "thinking": {
          // Show a placeholder assistant message that will be replaced by token stream
          ensureAssistant({ timestamp: data.timestamp });
          break;
        }

        // ── Token streaming ──
        case "token": {
          const token = data.token ?? data.content ?? "";
          if (!token) break;
          ensureAssistant({ timestamp: data.timestamp, agentSlug: data.agent_slug ?? data.agentSlug });
          assistantAccum.current!.content += token;
          // Write directly to DOM — instant, no React batching
          writeTokenToDOM(token);
          break;
        }

        // ── Tool calls (server sends one ToolCall object per event) ──
        case "tool_call": {
          // DON'T finalize — keep all text + tool calls in one message.
          // Only finalize on 'done'. This prevents duplicate-looking bubbles.
          ensureAssistant();
          assistantAccum.current!.toolCalls.push({
            name: data.function?.name ?? data.name ?? "",
            arguments: data.function?.arguments ?? data.arguments ?? "",
          });
          break;
        }

        // ── Tool results ──
        case "tool_result": {
          const toolMsg: StreamMessage = {
            id: generateId(),
            role: "tool",
            content: data.content ?? data.result ?? "",
            toolCallId:
              data.tool_call_id ?? data.toolCallId ?? data.id ?? undefined,
            agentSlug: data.agent_slug ?? data.agentSlug ?? undefined,
            timestamp: data.timestamp ?? nowISO(),
          };
          setMessages((prev) => [...prev, toolMsg]);
          break;
        }

        // ── Agent switching ──
        case "agent_switch": {
          // Finalize the previous agent's message
          finalizeAssistant();

          const switchMsg: StreamMessage = {
            id: generateId(),
            role: "system",
            content:
              data.message ??
              `Agent switched: ${data.agent_slug ?? data.agentSlug ?? "unknown"}`,
            agentSlug: data.agent_slug ?? data.agentSlug ?? undefined,
            timestamp: data.timestamp ?? nowISO(),
          };
          setMessages((prev) => [...prev, switchMsg]);
          break;
        }

        // ── Sub-agents ──
        case "subagent_spawn": {
          const spawnMsg: StreamMessage = {
            id: generateId(),
            role: "system",
            content:
              data.message ??
              `Spawning sub-agent: ${data.agent_slug ?? data.agentSlug ?? "unknown"}`,
            agentSlug: data.agent_slug ?? data.agentSlug ?? undefined,
            timestamp: data.timestamp ?? nowISO(),
          };
          setMessages((prev) => [...prev, spawnMsg]);
          break;
        }

        case "subagent_result": {
          // The sub-agent is done; add its result as a tool-like message
          const resultMsg: StreamMessage = {
            id: generateId(),
            role: "tool",
            content: data.result ?? data.summary ?? data.content ?? "",
            agentSlug: data.agent_slug ?? data.agentSlug ?? undefined,
            timestamp: data.timestamp ?? nowISO(),
          };
          setMessages((prev) => [...prev, resultMsg]);
          break;
        }

        // ── Skills ──
        case "skill_activated": {
          const skillMsg: StreamMessage = {
            id: generateId(),
            role: "system",
            content:
              data.message ??
              `Skill activated: ${data.skill_slug ?? data.skill ?? "unknown"}`,
            timestamp: data.timestamp ?? nowISO(),
          };
          setMessages((prev) => [...prev, skillMsg]);
          break;
        }

        // ── Plan / Steps ──
        case "plan_update": {
          setPlanState((prev) => {
            const planObj = (data.plan as ParticlePlan) ?? (data as ParticlePlan) ?? prev.plan;
            const newSteps: ParticleStep[] =
              data.steps ?? planObj?.steps ?? prev.steps;
            const newProgress = data.progress ?? computeProgressRef.current(newSteps);
            return {
              plan: planObj,
              steps: newSteps,
              progress: newProgress,
            };
          });
          break;
        }

        case "step_update": {
          setPlanState((prev) => {
            const updatedStep = data as Partial<ParticleStep> & { id: string };
            if (!updatedStep.id) return prev;
            const newSteps = prev.steps.map((s) =>
              s.id === updatedStep.id
                ? { ...s, ...updatedStep, status: (updatedStep.status as StepStatus) ?? s.status }
                : s
            );
            return {
              plan: prev.plan,
              steps: newSteps,
              progress: computeProgressRef.current(newSteps),
            };
          });
          break;
        }

        // ── Memory ──
        case "memory_update": {
          // Memory updates are informational; optionally surface as a system message
          // if the payload includes a summary or message field.
          const memoMsg = data.message ?? data.summary;
          if (memoMsg) {
            setMessages((prev) => [
              ...prev,
              {
                id: generateId(),
                role: "system",
                content: memoMsg,
                timestamp: data.timestamp ?? nowISO(),
              },
            ]);
          }
          break;
        }

        // ── Questions ──
        case "question": {
          // Structured question from ask_question tool
          if (data.options && Array.isArray(data.options)) {
            const q: PendingQuestion = {
              id: data.id ?? generateId(),
              question: data.question ?? "",
              options: data.options,
              context: data.context,
              allowsCustom: data.allowsCustom !== false, // default true
              toolCallId: data.toolCallId ?? data.tool_call_id,
            };
            setPendingQuestions((prev) => [...prev, q]);
          }
          // Always finalize assistant content (the AI may have streamed some
          // reasoning text before calling ask_question)
          finalizeAssistant();
          break;
        }

        // ── Compaction ──
        case "compaction": {
          const summary = data.messagesCompacted
            ? `Compacted ${data.messagesCompacted} messages (${data.tokensBefore?.toLocaleString() ?? "?"} → ${data.tokensAfter?.toLocaleString() ?? "?"} tokens)`
            : "Session history compacted";
          const compactionMsg: StreamMessage = {
            id: generateId(),
            role: "system",
            content: summary,
            timestamp: data.timestamp ?? nowISO(),
          };
          setMessages((prev) => [...prev, compactionMsg]);
          break;
        }

        // ── Stream end ──
        case "done": {
          finalizeAssistant();
          // The done event contains the full response text. Only surface as a
          // separate message if it's a non-streamed status message (e.g.,
          // "Maximum tool iterations reached.") that wasn't already streamed.
          // Skip if the content was already streamed as tokens.
          const msg = data.message ?? "";
          const isStatusMessage =
            msg.includes("Maximum tool iterations") ||
            msg.includes("Plan paused") ||
            msg.includes("Session limit");
          if (msg && isStatusMessage) {
            const doneMsg: StreamMessage = {
              id: generateId(),
              role: "assistant",
              content: msg,
              timestamp: data.timestamp ?? nowISO(),
            };
            setMessages((prev) => [...prev, doneMsg]);
          }
          break;
        }

        // ── Scrum events ──
        case "scrum_update": {
          // General scrum board update — refresh active tasks
          const tasks = (data.activeTasks ?? data.active_tasks ?? []) as Task[];
          const focused = (data.focusedTask ?? data.focused_task ?? null) as Task | null;
          setScrumState({
            focusedTask: focused ?? scrumStateRef.current?.focusedTask ?? null,
            activeTasks: tasks,
          });
          break;
        }

        case "task_status": {
          // Individual task status change
          const updatedTask = data as Partial<Task> & { id: string };
          if (!updatedTask.id) break;
          setScrumState((prev) => {
            const isActive = updatedTask.status === "to_do" || updatedTask.status === "in_progress";
            let newActive = prev.activeTasks;
            if (isActive) {
              // Add or update in active list
              const exists = newActive.findIndex((t) => t.id === updatedTask.id);
              if (exists >= 0) {
                newActive = newActive.map((t) =>
                  t.id === updatedTask.id ? { ...t, ...updatedTask } : t
                );
              } else {
                newActive = [...newActive, updatedTask as Task];
              }
            } else {
              // Remove from active list
              newActive = newActive.filter((t) => t.id !== updatedTask.id);
            }
            return {
              focusedTask:
                prev.focusedTask?.id === updatedTask.id
                  ? { ...prev.focusedTask, ...updatedTask }
                  : prev.focusedTask,
              activeTasks: newActive,
            };
          });
          break;
        }

        case "board_generated": {
          // Board was generated — show a system message
          const boardMsg = data.message ?? "Scrum board generated. Use /continue to start working.";
          const genMsg: StreamMessage = {
            id: generateId(),
            role: "system",
            content: boardMsg,
            timestamp: data.timestamp ?? nowISO(),
          };
          setMessages((prev) => [...prev, genMsg]);
          break;
        }

        // ── Context budget update ──
        case "context_update": {
          setContextState({
            usedTokens: data.usedTokens ?? data.used_tokens ?? 0,
            maxTokens: data.maxTokens ?? data.max_tokens ?? 128000,
            ratio: data.ratio ?? 0,
          });
          break;
        }

        // ── Errors ──
        case "error": {
          setError(data.message ?? data.error ?? "Unknown server error");
          break;
        }

        default:
          // Unknown events are silently ignored
          break;
      }
    }

  // ── Stop the current stream ──
  const stopStreaming = useCallback(() => {
    if (!streamingRef.current) return;
    // Abort the fetch request
    abortRef.current?.abort();
    // Finalize whatever content we accumulated so far
    finalizeAssistant();
    setStreamingState(false);
    abortRef.current = null;
    assistantAccum.current = null;
  }, [setStreamingState]);

  // ── Dismiss a pending question ──
  const dismissQuestion = useCallback((questionId: string) => {
    setPendingQuestions((prev) => prev.filter((q) => q.id !== questionId));
  }, []);

  // ── Switch chat mode ──
  const setChatMode = useCallback((mode: ChatMode) => {
    setChatModeState(mode);
  }, []);

  return {
    messages,
    streaming,
    error,
    sessionId,
    planState,
    scrumState,
    contextState,
    pendingQuestions,
    chatMode,
    streamingContentRef,
    streamingMessageId,
    sendMessage,
    stopStreaming,
    dismissQuestion,
    setChatMode,
    clearError,
    loadSession,
    resetSession,
  };
}
