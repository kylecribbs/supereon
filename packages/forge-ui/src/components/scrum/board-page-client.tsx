"use client";

import * as React from "react";
import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  FileCode,
  Layers,
  ListTodo,
  Loader2,
  PanelRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { KanbanBoard } from "@/components/scrum/kanban-board";
import { TreeView } from "@/components/scrum/tree-view";
import { ScrumStatusBadge, ScrumStatusIcon } from "@/components/scrum/scrum-status";
import { AgentBadge } from "@/components/scrum/agent-badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { BoardSummary, ScrumStatus, Task } from "@/types";

// ── Status lifecycle ──

const STATUS_ORDER: ScrumStatus[] = [
  "backlog",
  "to_do",
  "in_progress",
  "test",
  "human_review",
  "done",
];

function getNextStatus(current: ScrumStatus): ScrumStatus | undefined {
  const idx = STATUS_ORDER.indexOf(current);
  if (idx >= 0 && idx < STATUS_ORDER.length - 1) {
    return STATUS_ORDER[idx + 1];
  }
  return undefined;
}

function getPrevStatus(current: ScrumStatus): ScrumStatus | undefined {
  const idx = STATUS_ORDER.indexOf(current);
  if (idx > 0) {
    return STATUS_ORDER[idx - 1];
  }
  return undefined;
}

function getStatusLabel(status: ScrumStatus): string {
  const labels: Record<ScrumStatus, string> = {
    backlog: "Backlog",
    to_do: "To Do",
    in_progress: "In Progress",
    test: "Test",
    human_review: "Review",
    done: "Done",
  };
  return labels[status];
}

// ── Status count colours for header stats ──

const STATUS_COUNT_COLORS: Record<ScrumStatus, string> = {
  backlog: "text-zinc-500 bg-zinc-500/10",
  to_do: "text-sky-500 bg-sky-500/10",
  in_progress: "text-amber-500 bg-amber-500/10",
  test: "text-violet-500 bg-violet-500/10",
  human_review: "text-orange-500 bg-orange-500/10",
  done: "text-emerald-500 bg-emerald-500/10",
};

// ── Props ──

interface BoardPageClientProps {
  workspaceId: string;
}

// ── Component ──

export function BoardPageClient({ workspaceId }: BoardPageClientProps) {
  const router = useRouter();
  const [boardData, setBoardData] = useState<BoardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [transitioningStatus, setTransitioningStatus] = useState<string | null>(null);

  // Fetch board data
  const fetchBoard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/board`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? `Request failed (${res.status})`);
      }
      const json = await res.json();
      setBoardData(json.summary);
    } catch (err) {
      console.error("[BoardPageClient] Failed to fetch board:", err);
      setError(err instanceof Error ? err.message : "Failed to load board data");
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    fetchBoard();
  }, [fetchBoard]);

  // Task click handler
  const handleTaskClick = useCallback((task: Task) => {
    setSelectedTask(task);
    setDialogOpen(true);
  }, []);

  // Story click handler — open the first task if any
  const handleStoryClick = useCallback(
    (story: any) => {
      const tasks = story.tasks ?? [];
      if (tasks.length > 0) {
        handleTaskClick(tasks[0]);
      }
    },
    [handleTaskClick],
  );

  // Status transition handler
  const handleStatusTransition = useCallback(
    async (task: Task, newStatus: ScrumStatus) => {
      setTransitioningStatus(newStatus);
      try {
        const res = await fetch(
          `/api/workspaces/${workspaceId}/board/tasks/${task.id}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: newStatus }),
          },
        );

        if (!res.ok) {
          const body = await res.json().catch(() => null);
          throw new Error(body?.error ?? "Failed to update task status");
        }

        // Refresh board data
        await fetchBoard();

        // Update selected task in dialog
        setSelectedTask((prev) =>
          prev?.id === task.id ? { ...prev, status: newStatus } : prev,
        );
      } catch (err) {
        console.error("[BoardPageClient] Status transition failed:", err);
      } finally {
        setTransitioningStatus(null);
      }
    },
    [workspaceId, fetchBoard],
  );

  // ── Loading state ──

  if (loading) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 py-24">
        <Loader2 size={32} className="animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Loading board...</p>
      </div>
    );
  }

  // ── Error state ──

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 py-24">
        <p className="text-sm text-destructive">{error}</p>
        <Button variant="outline" onClick={fetchBoard}>
          Retry
        </Button>
      </div>
    );
  }

  // ── Empty state ──

  if (!boardData || boardData.epics.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 py-24">
        <div className="rounded-full bg-muted p-4">
          <ListTodo size={32} className="text-muted-foreground/60" />
        </div>
        <h2 className="text-lg font-semibold text-foreground">No board yet</h2>
        <p className="max-w-sm text-center text-sm text-muted-foreground">
          Use <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-mono">/plan</code>{" "}
          in chat to generate a scrum board with epics, stories, and tasks.
        </p>
        <Button
          variant="outline"
          onClick={() => router.push(`/workspaces/${workspaceId}/chat`)}
        >
          <PanelRight size={14} className="mr-1.5" />
          Open Chat
        </Button>
      </div>
    );
  }

  // ── Stats summary ──

  const { counts } = boardData;
  const totalStoryCount = boardData.epics.reduce(
    (sum, e) => sum + (e.stories?.length ?? 0),
    0,
  );
  const totalTaskCount = Object.values(counts.tasks).reduce((a, b) => a + b, 0);
  const doneTaskCount = counts.tasks.done ?? 0;

  return (
    <Tabs defaultValue="kanban" className="flex h-full flex-col">
      {/* ── Header ── */}
      <div className="flex flex-col gap-3 border-b border-border px-6 py-4">
        {/* Top row: title + back link + summary */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1 text-muted-foreground"
              onClick={() => router.push(`/workspaces/${workspaceId}/chat`)}
            >
              <ArrowLeft size={14} />
              <span className="text-xs">Back to Chat</span>
            </Button>
            <h1 className="text-lg font-semibold text-foreground">Scrum Board</h1>
          </div>

          {/* Summary mini-badges */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-lg border border-border/40 bg-muted/30 px-2.5 py-1.5">
              <Layers size={12} className="text-muted-foreground" />
              <span className="text-xs font-medium text-muted-foreground">
                {boardData.epics.length} epics
              </span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg border border-border/40 bg-muted/30 px-2.5 py-1.5">
              <ListTodo size={12} className="text-muted-foreground" />
              <span className="text-xs font-medium text-muted-foreground">
                {totalStoryCount} stories
              </span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg border border-border/40 bg-muted/30 px-2.5 py-1.5">
              <FileCode size={12} className="text-muted-foreground" />
              <span className="text-xs font-medium text-muted-foreground">
                {doneTaskCount}/{totalTaskCount} tasks
              </span>
            </div>
          </div>
        </div>

        {/* Status breakdown row */}
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_ORDER.map((status) => {
            const count =
              (counts.epics[status] ?? 0) +
              (counts.stories[status] ?? 0) +
              (counts.tasks[status] ?? 0);
            if (count === 0) return null;
            return (
              <span
                key={status}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                  STATUS_COUNT_COLORS[status],
                )}
              >
                <ScrumStatusIcon status={status} size={10} />
                {count}
              </span>
            );
          })}
        </div>

        {/* Tab toggle */}
        <TabsList>
          <TabsTrigger value="kanban">Kanban</TabsTrigger>
          <TabsTrigger value="tree">Tree View</TabsTrigger>
        </TabsList>
      </div>

      {/* ── Board content area ── */}
      <div className="flex-1 overflow-auto px-6 py-4">
        <TabsContent value="kanban" className="mt-0 h-full">
          <KanbanBoard
            boardData={boardData}
            onTaskClick={handleTaskClick}
            onStoryClick={handleStoryClick}
            className="h-full"
          />
        </TabsContent>

        <TabsContent value="tree" className="mt-0">
          <TreeView
            boardData={boardData}
            onTaskClick={handleTaskClick}
            onStoryClick={handleStoryClick}
          />
        </TabsContent>
      </div>

      {/* ── Task Detail Dialog ── */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="min-w-[500px] max-w-[600px]">
          {selectedTask && (
            <>
              <DialogHeader>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <DialogTitle className="flex items-center gap-2 pr-6">
                      <ScrumStatusIcon
                        status={selectedTask.status}
                        size={16}
                      />
                      <span className="truncate">{selectedTask.title}</span>
                    </DialogTitle>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <ScrumStatusBadge status={selectedTask.status} />
                      <AgentBadge
                        agentSlug={selectedTask.agent_slug}
                        agentOverride={selectedTask.agent_override}
                      />
                    </div>
                  </div>
                </div>
              </DialogHeader>

              {/* Description */}
              {selectedTask.description && (
                <div className="mt-2">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground/60">
                    Description
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    {selectedTask.description}
                  </p>
                </div>
              )}

              {/* File changes */}
              {selectedTask.file_changes &&
                selectedTask.file_changes.length > 0 && (
                  <div className="mt-3">
                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground/60">
                      File Changes
                    </p>
                    <div className="mt-1 space-y-1">
                      {selectedTask.file_changes.map((change, i) => (
                        <div
                          key={i}
                          className="flex items-center gap-1.5 text-xs text-muted-foreground"
                        >
                          <FileCode size={12} />
                          <span className="truncate">{change.path}</span>
                          <span
                            className={cn(
                              "shrink-0 rounded px-1 py-0 text-[10px] font-medium",
                              change.action === "create" &&
                                "bg-emerald-500/10 text-emerald-600",
                              change.action === "edit" &&
                                "bg-sky-500/10 text-sky-600",
                              change.action === "delete" &&
                                "bg-rose-500/10 text-rose-600",
                            )}
                          >
                            {change.action}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* Output / result summary */}
              {(selectedTask.output || selectedTask.result_summary) && (
                <div className="mt-3">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground/60">
                    {selectedTask.output ? "Output" : "Result"}
                  </p>
                  <pre className="mt-1 max-h-40 overflow-auto rounded-md bg-muted p-3 text-xs leading-relaxed text-foreground">
                    {selectedTask.output ?? selectedTask.result_summary}
                  </pre>
                </div>
              )}

              {/* Timing info */}
              <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
                {selectedTask.started_at && (
                  <span>
                    Started:{" "}
                    {new Date(selectedTask.started_at).toLocaleString()}
                  </span>
                )}
                {selectedTask.completed_at && (
                  <span>
                    Completed:{" "}
                    {new Date(selectedTask.completed_at).toLocaleString()}
                  </span>
                )}
              </div>

              {/* Status transition buttons */}
              <DialogFooter className="mt-4 border-t border-border pt-4">
                <div className="flex w-full items-center justify-between">
                  {/* Previous status */}
                  <div>
                    {(() => {
                      const prev = getPrevStatus(selectedTask.status);
                      if (!prev) return <div />;
                      return (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={transitioningStatus === prev}
                          onClick={() =>
                            handleStatusTransition(selectedTask, prev)
                          }
                        >
                          {transitioningStatus === prev ? (
                            <Loader2
                              size={12}
                              className="mr-1 animate-spin"
                            />
                          ) : (
                            <ChevronLeft size={14} className="mr-1" />
                          )}
                          Move to {getStatusLabel(prev)}
                        </Button>
                      );
                    })()}
                  </div>

                  {/* Next status */}
                  <div>
                    {(() => {
                      const next = getNextStatus(selectedTask.status);
                      if (!next) return <div />;
                      return (
                        <Button
                          size="sm"
                          disabled={transitioningStatus === next}
                          onClick={() =>
                            handleStatusTransition(selectedTask, next)
                          }
                        >
                          {transitioningStatus === next ? (
                            <Loader2
                              size={12}
                              className="mr-1 animate-spin"
                            />
                          ) : (
                            <ChevronRight size={14} className="mr-1" />
                          )}
                          Move to {getStatusLabel(next)}
                        </Button>
                      );
                    })()}
                  </div>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Tabs>
  );
}
