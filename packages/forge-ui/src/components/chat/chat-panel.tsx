"use client";

import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Send,
  Loader2,
  Bot,
  User,
  Kanban,
  Terminal,
  Square,
  ArrowDown,
  ChevronRight,
  Wrench,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";
import { ScrumPanel } from "@/components/scrum/scrum-panel";
import { SessionAccordion } from "./session-sidebar";
import { PlanPanel } from "./plan-panel";
import { QuestionSidebar } from "./question-sidebar";
import { ModeSwitcher } from "./mode-switcher";
import { SlashCommandMenu } from "./slash-command-menu";
import {
  useChatStream,
  type StreamMessage,
} from "@/hooks/use-chat-stream";
import { isSlashCommand, parseSlashCommand } from "@/lib/slash-commands";
import { CHAT_MODES, type ChatMode } from "@/lib/chat-modes";

interface ChatPanelProps {
  workspaceId: string;
}

export function ChatPanel({ workspaceId }: ChatPanelProps) {
  const router = useRouter();
  const [scrumPanelOpen, setScrumPanelOpen] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState("");

  // ── Chat stream hook ──
  const {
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
    clearError,
    loadSession,
    resetSession,
    dismissQuestion,
    setChatMode,
  } = useChatStream(workspaceId);

  // ── Smart scroll tracking ──
  const isStickyRef = useRef(true);
  const [showScrollDown, setShowScrollDown] = useState(false);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    isStickyRef.current = atBottom;
    setShowScrollDown(!atBottom);
  }, []);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    isStickyRef.current = true;
    setShowScrollDown(false);
  }, []);

  useEffect(() => {
    if (isStickyRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages]);

  useEffect(() => {
    if (!streaming) return;
    const interval = setInterval(() => {
      if (isStickyRef.current) {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }
    }, 150);
    return () => clearInterval(interval);
  }, [streaming]);

  const handleViewBoard = useCallback(() => {
    router.push(`/workspaces/${workspaceId}/board`);
  }, [router, workspaceId]);

  const handleSelectSession = useCallback(
    async (sid: string) => {
      await loadSession(sid);
    },
    [loadSession],
  );

  const handleNewSession = useCallback(() => {
    resetSession();
    setInput("");
  }, [resetSession]);

  // ── Mode switching ──
  const handleModeChange = useCallback(
    (mode: ChatMode) => {
      setChatMode(mode);
    },
    [setChatMode],
  );

  // ── Slash command detection ──
  const trimmedInput = input.trim();
  const isSlashCmd = isSlashCommand(trimmedInput);
  const showSlashMenu = trimmedInput.startsWith("/") && !trimmedInput.includes(" ");

  // ── Handle slash command selection from menu ──
  const handleSlashSelect = useCallback(
    (command: string) => {
      // Put the command in the input — let the user add args if needed
      setInput(command + " ");
    },
    [],
  );

  // ── Submit handler ──
  const onSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || streaming) return;

    setInput("");

    // Check for mode-switching slash commands
    const cmd = parseSlashCommand(text);
    if (cmd?.type === "plan") {
      setChatMode("plan");
      if (cmd.description) {
        // Has a description — send it to the AI
        await sendMessage(text, { mode: "plan" });
      }
      // No description — just switch mode, let user type their idea next
      return;
    }
    if (cmd?.type === "ask") {
      setChatMode("ask");
      await sendMessage("I want to ask questions about the codebase.", { mode: "ask" });
      return;
    }
    if (cmd?.type === "build") {
      setChatMode("build");
      // Don't send anything — just switch mode
      return;
    }
    if (cmd?.type === "clear") {
      resetSession();
      return;
    }
    if (cmd?.type === "generate") {
      // Switch to build mode and tell AI to generate from plan
      setChatMode("build");
      await sendMessage(
        "Read all the .plan/*.md files in the workspace and generate a complete scrum board with epics, stories, and tasks based on the plan. Use the create_scrum_board tool.",
        { mode: "build" },
      );
      return;
    }

    await sendMessage(text);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      // Don't intercept if slash menu is handling navigation
      if (showSlashMenu) {
        // Let the slash menu's capture-phase listener handle Enter
        // If it doesn't (no selection), fall through to submit
        // We use a small timeout to let the menu's handler run first
        return;
      }
      e.preventDefault();
      onSubmit(e);
    }
  };

  // ── Plan panel callbacks ──
  const handleCreatePlan = useCallback(
    async (title: string, description: string) => {
      await sendMessage(
        `/plan ${title}${description ? `: ${description}` : ""}`,
        { mode: "plan" },
      );
    },
    [sendMessage],
  );

  const handleAdvanceStep = useCallback(
    async (stepId: string) => {
      await sendMessage(`/execute step ${stepId}`);
    },
    [sendMessage],
  );

  const handlePausePlan = useCallback(async () => {
    await sendMessage("/pause");
  }, [sendMessage]);

  const handleResumePlan = useCallback(async () => {
    await sendMessage("/continue");
  }, [sendMessage]);

  // ── Question sidebar callbacks ──
  const handleAnswerQuestion = useCallback(
    async (questionId: string, answer: string) => {
      dismissQuestion(questionId);
      await sendMessage(answer);
    },
    [sendMessage, dismissQuestion],
  );

  const handleDismissQuestion = useCallback(
    (questionId: string) => {
      dismissQuestion(questionId);
    },
    [dismissQuestion],
  );

  const modeColor = CHAT_MODES[chatMode];

  return (
    <div className="flex h-full">
      {/* Main chat column */}
      <div className="flex flex-1 flex-col min-w-0 relative">
        {/* Session accordion */}
        <SessionAccordion
          workspaceId={workspaceId}
          activeSessionId={sessionId}
          onSelectSession={handleSelectSession}
          onNewSession={handleNewSession}
        />

        {/* Mode switcher */}
        <ModeSwitcher
          mode={chatMode}
          onChange={handleModeChange}
          disabled={streaming}
        />

        {/* Messages */}
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto p-4 space-y-4 relative"
        >
          {messages.length === 0 && !streaming && (
            <div className="flex h-full flex-col items-center justify-center text-center text-muted-foreground">
              <Bot className="h-12 w-12 mb-4 opacity-40" />
              <p className="text-lg font-medium">SecureAI Forge Agent</p>
              <p className="text-sm mt-1 max-w-md">
                {chatMode === "plan"
                  ? "You're in Plan mode. Describe what you want to build and I'll ask questions."
                  : chatMode === "ask"
                    ? "You're in Ask mode. Ask me anything about the codebase."
                    : "Ask me to plan, build, debug, or deploy your application."}
              </p>
              <p className="text-xs mt-3 text-muted-foreground/70">
                Type / to see available commands
              </p>
            </div>
          )}
          {messages.map((msg: StreamMessage) => (
            <MessageBubble
              key={msg.id}
              msg={msg}
              isStreaming={streaming && msg.id === streamingMessageId}
              streamingContentRef={
                streaming && msg.id === streamingMessageId
                  ? streamingContentRef
                  : undefined
              }
            />
          ))}
          {streaming && !streamingMessageId && (
            <div className="flex gap-3 justify-start">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
                <Bot className="h-4 w-4 text-primary" />
              </div>
              <div className="max-w-[80%] rounded-lg px-4 py-2 text-sm bg-muted text-foreground">
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Thinking...
                </span>
              </div>
            </div>
          )}
          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-600 dark:border-red-800 dark:bg-red-950/50 dark:text-red-400">
              <span>{error}</span>
              <button
                onClick={clearError}
                className="ml-auto text-xs underline hover:no-underline"
              >
                dismiss
              </button>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Scroll-to-bottom floating button */}
        {showScrollDown && (
          <button
            onClick={scrollToBottom}
            className="absolute bottom-20 left-1/2 -translate-x-1/2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg hover:bg-primary/90 transition-colors"
            aria-label="Scroll to bottom"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        )}

        {/* Context usage indicator */}
        {contextState.usedTokens > 0 && (
          <div className="border-t border-border px-4 py-1.5 flex items-center gap-2 text-[11px] text-muted-foreground">
            <span>Context</span>
            <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-300",
                  contextState.ratio < 0.6
                    ? "bg-green-500"
                    : contextState.ratio < 0.8
                      ? "bg-yellow-500"
                      : "bg-red-500",
                )}
                style={{ width: `${Math.min(100, contextState.ratio * 100)}%` }}
              />
            </div>
            <span className="tabular-nums whitespace-nowrap">
              {(contextState.usedTokens / 1000).toFixed(1)}K / {(contextState.maxTokens / 1000).toFixed(0)}K
            </span>
            {contextState.ratio > 0.7 && (
              <button
                onClick={() => sendMessage("/compact")}
                disabled={streaming}
                className="text-[10px] text-primary hover:underline disabled:opacity-50"
              >
                compact
              </button>
            )}
          </div>
        )}

        {/* Input */}
        <form onSubmit={onSubmit} className="border-t border-border p-4 relative">
          {/* Slash command autocomplete menu */}
          {showSlashMenu && (
            <SlashCommandMenu
              input={trimmedInput}
              onSelect={handleSlashSelect}
              onDismiss={() => {}}
            />
          )}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              {/* Slash command badge */}
              {isSlashCmd && (
                <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium",
                      modeColor.color.bg,
                      modeColor.color.text,
                    )}
                  >
                    <Terminal className="h-3 w-3" />
                    Command
                  </span>
                </div>
              )}
              <input
                name="message"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  isSlashCmd
                    ? "Type a slash command..."
                    : chatMode === "plan"
                      ? "Describe what you want to plan..."
                      : chatMode === "ask"
                        ? "Ask about the codebase..."
                        : "Ask the AI to plan, build, or debug..."
                }
                className={cn(
                  "w-full rounded-lg border border-input bg-background px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-ring transition-all",
                  isSlashCmd && "pl-20",
                )}
                disabled={streaming}
                autoComplete="off"
              />
            </div>
            <button
              type="button"
              onClick={() => setScrumPanelOpen(!scrumPanelOpen)}
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-lg border transition-colors",
                scrumPanelOpen
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-input bg-background text-muted-foreground hover:bg-accent hover:text-accent-foreground",
              )}
              aria-label="Toggle scrum panel"
            >
              <Kanban className="h-4 w-4" />
            </button>
            {streaming ? (
              <button
                type="button"
                onClick={stopStreaming}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-destructive text-destructive-foreground hover:bg-destructive/90 transition-colors"
                aria-label="Stop generating"
              >
                <Square className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground disabled:opacity-50"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Plan panel (right side, shown when there's an active plan) */}
      {planState.plan && (
        <PlanPanel
          plan={planState.plan}
          steps={planState.steps}
          progress={planState.progress}
          onCreatePlan={handleCreatePlan}
          onAdvanceStep={handleAdvanceStep}
          onPausePlan={handlePausePlan}
          onResumePlan={handleResumePlan}
        />
      )}

      {/* Question sidebar (shown when AI asks structured questions) */}
      {pendingQuestions.length > 0 && (
        <QuestionSidebar
          questions={pendingQuestions}
          onAnswer={handleAnswerQuestion}
          onDismiss={handleDismissQuestion}
        />
      )}

      {/* Scrum panel */}
      <ScrumPanel
        workspaceId={workspaceId}
        focusedTask={scrumState.focusedTask}
        activeTasks={scrumState.activeTasks}
        onViewBoard={handleViewBoard}
        isOpen={scrumPanelOpen}
        onToggle={() => setScrumPanelOpen(false)}
      />
    </div>
  );
}

// ── Mode border colors ──
const MODE_BORDER: Record<string, string> = {
  plan: "border-l-purple-500",
  ask: "border-l-blue-500",
  build: "border-l-green-500",
};

const MODE_LABEL: Record<string, string> = {
  plan: "PLAN",
  ask: "ASK",
  build: "BUILD",
};

const MODE_LABEL_COLOR: Record<string, string> = {
  plan: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300",
  ask: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  build: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
};

// ── Collapsible Tool Result ──

interface ToolResultBubbleProps {
  content: string;
  toolCallId?: string;
}

function ToolResultBubble({ content }: ToolResultBubbleProps) {
  const [expanded, setExpanded] = useState(false);

  // Generate a short summary from the content
  const summary = useMemo(() => {
    const trimmed = content.trim();
    // Try to parse as JSON array (list_files result)
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return `${parsed.length} item${parsed.length !== 1 ? "s" : ""}`;
      }
      if (typeof parsed === "object" && parsed !== null) {
        return "Result";
      }
    } catch {
      // Not JSON
    }
    // Text result — show first 80 chars
    if (trimmed.length > 80) {
      return trimmed.slice(0, 80) + "...";
    }
    return trimmed || "Result";
  }, [content]);

  return (
    <div className="flex justify-center">
      <button
        onClick={() => setExpanded(!expanded)}
        className="group flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-[11px] font-mono text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors max-w-[90%]"
      >
        <Wrench className="h-3 w-3 shrink-0" />
        <ChevronRight
          className={cn(
            "h-3 w-3 shrink-0 transition-transform",
            expanded && "rotate-90",
          )}
        />
        <span className="truncate">{summary}</span>
      </button>
      {expanded && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => setExpanded(false)}>
          <div
            className="max-h-[80vh] max-w-[80vw] w-[600px] rounded-lg border border-border bg-card shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-4 py-2 bg-muted/50">
              <span className="text-xs font-medium text-muted-foreground">Tool Result</span>
              <button
                onClick={() => setExpanded(false)}
                className="text-muted-foreground hover:text-foreground text-xs"
              >
                Close
              </button>
            </div>
            <pre className="flex-1 overflow-auto p-4 text-xs font-mono whitespace-pre-wrap break-all">
              {content}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Message Bubble ──

interface MessageBubbleProps {
  msg: StreamMessage;
  isStreaming: boolean;
  streamingContentRef?: React.MutableRefObject<HTMLDivElement | null>;
}

function MessageBubble({ msg, isStreaming, streamingContentRef }: MessageBubbleProps) {
  const modeBorder = msg.mode ? MODE_BORDER[msg.mode] : "";
  const modeLabel = msg.mode ? MODE_LABEL[msg.mode] : null;
  const modeLabelColor = msg.mode ? MODE_LABEL_COLOR[msg.mode] : "";

  // System messages
  if (msg.role === "system") {
    return (
      <div className="flex justify-center">
        <div className="rounded-full bg-muted/50 px-4 py-1 text-xs text-muted-foreground">
          {msg.content}
        </div>
      </div>
    );
  }

  // Tool messages — collapsible
  if (msg.role === "tool") {
    return <ToolResultBubble content={msg.content} toolCallId={msg.toolCallId} />;
  }

  // Strip think tags from persisted content as safety net
  const cleanContent = msg.content
    .replace(/<think[^>]*>[\s\S]*?<\/think\s*>/g, "")
    .replace(/<think[^>]*>[\s\S]*$/g, "")
    .trim();

  return (
    <div
      className={cn(
        "flex gap-3",
        msg.role === "user" ? "justify-end" : "justify-start",
      )}
    >
      {msg.role === "assistant" && (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
          <Bot className="h-4 w-4 text-primary" />
        </div>
      )}
      <div
        className={cn(
          "max-w-[80%] rounded-lg px-4 py-2 text-sm border-l-2",
          msg.role === "user"
            ? "bg-primary text-primary-foreground"
            : "bg-muted text-foreground",
          modeBorder,
        )}
      >
        {/* Mode label badge */}
        {modeLabel && (
          <div className="mb-1">
            <span className={cn("inline-block rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wider", modeLabelColor)}>
              {modeLabel}
            </span>
          </div>
        )}
        {msg.role === "user" ? (
          <div className="whitespace-pre-wrap">{msg.content}</div>
        ) : isStreaming ? (
          <div
            ref={streamingContentRef}
            className="prose prose-sm max-w-none dark:prose-invert prose-p:my-1 prose-pre:my-2 prose-pre:bg-background prose-pre:p-3 prose-code:text-xs prose-headings:my-2 whitespace-pre-wrap"
          />
        ) : cleanContent ? (
          <div className="prose prose-sm max-w-none dark:prose-invert prose-p:my-1 prose-pre:my-2 prose-pre:bg-background prose-pre:p-3 prose-code:text-xs prose-headings:my-2">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {cleanContent}
            </ReactMarkdown>
          </div>
        ) : null}
        {/* Inline tool call indicators */}
        {!isStreaming && msg.toolCalls && msg.toolCalls.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {msg.toolCalls.map((tc, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1 rounded bg-background/50 px-1.5 py-0.5 text-[9px] font-mono text-muted-foreground"
              >
                <Wrench className="h-2.5 w-2.5" />
                {tc.name}
              </span>
            ))}
          </div>
        )}
      </div>
      {msg.role === "user" && (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary">
          <User className="h-4 w-4 text-secondary-foreground" />
        </div>
      )}
    </div>
  );
}
