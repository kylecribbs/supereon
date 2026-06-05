"use client";

import * as React from "react";
import { FileCode } from "lucide-react";
import { cn } from "@/lib/utils";
import { ScrumStatusBadge, ScrumStatusIcon, SCRUM_STATUS_CONFIG } from "./scrum-status";
import { AgentBadge } from "./agent-badge";
import type { Task } from "@/types";

interface TaskCardProps {
  task: Task;
  onClick?: () => void;
  compact?: boolean;
  className?: string;
}

export function TaskCard({ task, onClick, compact = false, className }: TaskCardProps) {
  const statusConfig = SCRUM_STATUS_CONFIG[task.status];
  const fileChangeCount = task.file_changes?.length ?? 0;

  if (compact) {
    return (
      <div
        onClick={onClick}
        className={cn(
          "group cursor-pointer rounded-lg border border-border/60 bg-card/80 p-2.5 transition-all",
          "hover:border-border hover:bg-card hover:shadow-sm",
          "border-l-[3px]",
          statusConfig.borderClass,
          className,
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="line-clamp-2 text-xs font-medium leading-snug text-foreground">
            {task.title}
          </p>
          <ScrumStatusBadge status={task.status} className="shrink-0" />
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onClick}
      className={cn(
        "group cursor-pointer rounded-xl border border-border/60 bg-card p-3.5 transition-all",
        "hover:border-border hover:bg-card hover:shadow-sm",
        "border-l-[3px]",
        statusConfig.borderClass,
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <h4 className="line-clamp-2 text-sm font-medium leading-snug text-foreground">
          {task.title}
        </h4>
        <ScrumStatusIcon status={task.status} className="shrink-0 mt-0.5" />
      </div>

      {task.description && (
        <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">
          {task.description}
        </p>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <ScrumStatusBadge status={task.status} />
        <AgentBadge
          agentSlug={task.agent_slug}
          agentOverride={task.agent_override}
        />
        {fileChangeCount > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
            <FileCode size={10} />
            {fileChangeCount}
          </span>
        )}
      </div>

      {task.result_summary && (
        <p className="mt-2 line-clamp-1 text-[11px] text-muted-foreground/80">
          {task.result_summary}
        </p>
      )}
    </div>
  );
}
