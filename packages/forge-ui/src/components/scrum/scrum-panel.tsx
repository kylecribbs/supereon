"use client";

import * as React from "react";
import {
  ArrowRight,
  Loader2,
  FileCode,
  Clock,
  CheckCircle2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { TaskCard } from "./task-card";
import { ScrumStatusBadge, ScrumStatusIcon } from "./scrum-status";
import { AgentBadge } from "./agent-badge";
import type { Task } from "@/types";

interface ScrumPanelProps {
  workspaceId: string;
  focusedTask?: Task | null;
  activeTasks?: Task[];
  onViewBoard?: () => void;
  isOpen: boolean;
  onToggle: () => void;
  className?: string;
}

export function ScrumPanel({
  focusedTask,
  activeTasks = [],
  onViewBoard,
  isOpen,
  onToggle,
}: ScrumPanelProps) {
  const [width, setWidth] = React.useState(320);
  const [isResizing, setIsResizing] = React.useState(false);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const startXRef = React.useRef(0);
  const startWidthRef = React.useRef(width);

  const activeCount = activeTasks.filter(
    (t) => t.status === "to_do" || t.status === "in_progress",
  ).length;

  const handleResizeStart = React.useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setIsResizing(true);
      startXRef.current = e.clientX;
      startWidthRef.current = width;
    },
    [width],
  );

  React.useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;
      const delta = startXRef.current - e.clientX;
      const newWidth = Math.max(240, Math.min(600, startWidthRef.current + delta));
      setWidth(newWidth);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    if (isResizing) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    }

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isResizing]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      ref={panelRef}
      className={cn(
        "relative flex shrink-0 flex-col border-l border-border bg-card",
        isResizing && "transition-none",
      )}
      style={{ width }}
    >
      {/* Resize handle */}
      <div
        onMouseDown={handleResizeStart}
        className="absolute left-0 top-0 z-10 h-full w-1 cursor-col-resize hover:bg-primary/20 active:bg-primary/40"
        style={{ transform: "translateX(-50%)" }}
      />

      {/* Header */}
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-foreground">Scrum Board</h2>
          {activeCount > 0 && (
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {activeCount} active
            </span>
          )}
        </div>
        <button
          onClick={onToggle}
          className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          aria-label="Close panel"
        >
          <X size={16} />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-3 py-3">
        {/* Focused task detail */}
        {focusedTask && (
          <div className="mb-4 rounded-xl border border-border/60 bg-muted/30 p-3.5">
            <div className="flex items-start gap-2">
              <ScrumStatusIcon
                status={focusedTask.status}
                size={16}
                className="mt-0.5 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold leading-snug text-foreground">
                  {focusedTask.title}
                </h3>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <ScrumStatusBadge status={focusedTask.status} />
                  <AgentBadge
                    agentSlug={focusedTask.agent_slug}
                    agentOverride={focusedTask.agent_override}
                  />
                </div>
              </div>
            </div>

            {focusedTask.description && (
              <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
                {focusedTask.description}
              </p>
            )}

            {focusedTask.file_changes && focusedTask.file_changes.length > 0 && (
              <div className="mt-2.5">
                <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground/60">
                  File Changes
                </p>
                <div className="mt-1 space-y-1">
                  {focusedTask.file_changes.slice(0, 5).map((change, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-1.5 text-[11px] text-muted-foreground"
                    >
                      <FileCode size={10} />
                      <span className="truncate">{change.path}</span>
                      <span
                        className={cn(
                          "shrink-0 rounded px-1 py-0 text-[9px] font-medium",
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
                  {focusedTask.file_changes.length > 5 && (
                    <p className="text-[10px] text-muted-foreground/60">
                      +{focusedTask.file_changes.length - 5} more
                    </p>
                  )}
                </div>
              </div>
            )}

            {focusedTask.output && (
              <div className="mt-2.5">
                <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground/60">
                  Output
                </p>
                <pre className="mt-1 max-h-32 overflow-auto rounded-md bg-background p-2 text-[11px] text-muted-foreground">
                  {focusedTask.output}
                </pre>
              </div>
            )}

            {focusedTask.started_at && !focusedTask.completed_at && (
              <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-amber-600">
                <Loader2 size={12} className="animate-spin" />
                <span>
                  Running since{" "}
                  {new Date(focusedTask.started_at).toLocaleTimeString()}
                </span>
              </div>
            )}

            {focusedTask.completed_at && (
              <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-emerald-600">
                <CheckCircle2 size={12} />
                <span>
                  Completed{" "}
                  {new Date(focusedTask.completed_at).toLocaleTimeString()}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Active tasks list */}
        {activeTasks.length > 0 && (
          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/60">
              Active Tasks
            </p>
            <div className="space-y-2">
              {activeTasks.map((task) => (
                <TaskCard key={task.id} task={task} compact />
              ))}
            </div>
          </div>
        )}

        {activeTasks.length === 0 && !focusedTask && (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <Clock size={24} className="text-muted-foreground/40" />
            <p className="mt-2 text-sm text-muted-foreground">
              No active tasks
            </p>
            <p className="mt-1 text-xs text-muted-foreground/60">
              Tasks will appear here when work starts
            </p>
          </div>
        )}

        {/* View full board link */}
        <button
          onClick={onViewBoard}
          className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border py-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          View Full Board
          <ArrowRight size={12} />
        </button>
      </div>
    </div>
  );
}
