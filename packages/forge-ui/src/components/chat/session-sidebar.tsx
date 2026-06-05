"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Plus,
  MessageSquare,
  Trash2,
  Clock,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Session {
  id: string;
  title: string | null;
  status: string;
  agent_mode: string;
  created_at: string;
  updated_at: string;
}

interface SessionAccordionProps {
  workspaceId: string;
  activeSessionId: string | null;
  onSelectSession: (sessionId: string) => void;
  onNewSession: () => void;
}

function formatRelativeTime(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffInSeconds < 60) return "Just now";
  if (diffInSeconds < 3600) {
    const minutes = Math.floor(diffInSeconds / 60);
    return `${minutes} minute${minutes > 1 ? "s" : ""} ago`;
  }
  if (diffInSeconds < 86400) {
    const hours = Math.floor(diffInSeconds / 3600);
    return `${hours} hour${hours > 1 ? "s" : ""} ago`;
  }
  if (diffInSeconds < 172800) return "Yesterday";
  if (diffInSeconds < 604800) {
    const days = Math.floor(diffInSeconds / 86400);
    return `${days} days ago`;
  }
  if (diffInSeconds < 2592000) {
    const weeks = Math.floor(diffInSeconds / 604800);
    return `${weeks} week${weeks > 1 ? "s" : ""} ago`;
  }

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function getAgentModeColor(agentMode: string): string {
  const mode = agentMode.toLowerCase();
  if (mode === "code") return "bg-blue-100 text-blue-700 border-blue-200";
  if (mode === "plan") return "bg-purple-100 text-purple-700 border-purple-200";
  if (mode === "ask") return "bg-green-100 text-green-700 border-green-200";
  if (mode === "debug") return "bg-orange-100 text-orange-700 border-orange-200";
  return "bg-gray-100 text-gray-700 border-gray-200";
}

export function SessionAccordion({
  workspaceId,
  activeSessionId,
  onSelectSession,
  onNewSession,
}: SessionAccordionProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchSessions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/sessions`);
      if (!res.ok) {
        throw new Error(`Failed to fetch sessions: ${res.status}`);
      }
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.sessions ?? [];
      setSessions(list.filter((s: Session) => s.status !== "deleted"));
    } catch (err) {
      console.error("Error fetching sessions:", err);
      setSessions([]);
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions, activeSessionId]);

  const handleDelete = useCallback(
    async (e: React.MouseEvent, sessionId: string) => {
      e.stopPropagation();
      try {
        const res = await fetch(
          `/api/workspaces/${workspaceId}/sessions/${sessionId}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: "deleted" }),
          },
        );
        if (res.ok) {
          setSessions((prev) =>
            prev.filter((session) => session.id !== sessionId),
          );
        }
      } catch (err) {
        console.error("Error deleting session:", err);
      }
    },
    [workspaceId],
  );

  const handleSelect = useCallback(
    (sessionId: string) => {
      onSelectSession(sessionId);
      setIsOpen(false);
    },
    [onSelectSession],
  );

  const handleNew = useCallback(() => {
    onNewSession();
    setIsOpen(false);
    setTimeout(() => fetchSessions(), 500);
  }, [onNewSession, fetchSessions]);

  return (
    <div className="border-b border-border">
      {/* Collapsed bar */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className={cn(
            "flex w-full items-center justify-between px-4 py-2",
            "text-xs font-medium text-muted-foreground transition-colors hover:bg-accent/50",
          )}
        >
          <span className="flex items-center gap-2">
            <MessageSquare className="h-3.5 w-3.5" />
            Chat History ({sessions.length} session
            {sessions.length !== 1 ? "s" : ""})
          </span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      )}

      {/* Expanded accordion */}
      {isOpen && (
        <div className="flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border px-4 py-2">
            <button
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <ChevronDown className="h-3.5 w-3.5" />
              Chat History ({sessions.length} session
              {sessions.length !== 1 ? "s" : ""})
            </button>
            <button
              onClick={handleNew}
              className="flex items-center gap-1.5 rounded-md bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <Plus className="h-3 w-3" />
              New Chat
            </button>
          </div>

          {/* Session list */}
          <div className="max-h-64 overflow-y-auto px-2 py-2">
            {loading ? (
              <div className="flex items-center justify-center py-6">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              </div>
            ) : sessions.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
                <MessageSquare className="mb-2 h-8 w-8 text-muted-foreground/40" />
                <p className="text-sm font-medium text-muted-foreground">
                  No conversations yet.
                </p>
                <p className="mt-1 text-xs text-muted-foreground/70">
                  Start a new chat!
                </p>
              </div>
            ) : (
              <div className="space-y-0.5">
                {sessions.map((session) => {
                  const isActive = session.id === activeSessionId;
                  return (
                    <button
                      key={session.id}
                      onClick={() => handleSelect(session.id)}
                      className={cn(
                        "group relative flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-all duration-150",
                        "hover:bg-accent/50",
                        isActive && "bg-accent shadow-sm",
                      )}
                    >
                      {/* Active indicator */}
                      {isActive && (
                        <div className="absolute bottom-1 left-0 top-1 w-[3px] rounded-r-full bg-primary" />
                      )}

                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted transition-colors group-hover:bg-muted/80">
                        <MessageSquare
                          className={cn(
                            "h-3.5 w-3.5 transition-colors",
                            isActive
                              ? "text-primary"
                              : "text-muted-foreground/60",
                          )}
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p
                            className={cn(
                              "truncate text-sm transition-colors",
                              isActive
                                ? "font-semibold text-foreground"
                                : "font-medium text-muted-foreground group-hover:text-foreground",
                            )}
                          >
                            {session.title || "Untitled Chat"}
                          </p>

                          <span
                            onClick={(e) => handleDelete(e, session.id)}
                            className="shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
                            role="button"
                            aria-label="Delete session"
                          >
                            <Trash2 className="h-3 w-3 text-muted-foreground/60 transition-colors hover:text-red-500" />
                          </span>
                        </div>

                        <div className="mt-0.5 flex items-center gap-2">
                          <span
                            className={cn(
                              "inline-flex items-center rounded-full border px-1.5 py-0 text-[10px] font-medium uppercase tracking-wide",
                              getAgentModeColor(session.agent_mode),
                            )}
                          >
                            {session.agent_mode}
                          </span>
                          <span className="flex items-center gap-1 text-[11px] text-muted-foreground/60">
                            <Clock className="h-2.5 w-2.5" />
                            {formatRelativeTime(session.updated_at)}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
