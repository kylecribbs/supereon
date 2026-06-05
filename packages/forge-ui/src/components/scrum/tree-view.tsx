"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { EpicCard } from "./epic-card";
import type { BoardSummary, Story, Task } from "@/types";

interface TreeViewProps {
  boardData: BoardSummary;
  onTaskClick?: (task: Task) => void;
  onStoryClick?: (story: Story) => void;
  className?: string;
}

export function TreeView({
  boardData,
  onTaskClick,
  onStoryClick,
  className,
}: TreeViewProps) {
  const [expandedEpics, setExpandedEpics] = React.useState<Set<string>>(() => {
    // Expand the first epic by default
    const firstEpicId = boardData.epics[0]?.id;
    if (firstEpicId) return new Set([firstEpicId]);
    return new Set();
  });

  const toggleEpic = (epicId: string) => {
    setExpandedEpics((prev) => {
      const next = new Set(prev);
      if (next.has(epicId)) {
        next.delete(epicId);
      } else {
        next.add(epicId);
      }
      return next;
    });
  };

  return (
    <div className={cn("space-y-3", className)}>
      {boardData.epics.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border/60 py-12">
          <p className="text-sm text-muted-foreground">No epics yet</p>
          <p className="mt-1 text-xs text-muted-foreground/60">
            Use /plan in chat to generate work items
          </p>
        </div>
      )}

      {boardData.epics.map((epic) => (
        <EpicCard
          key={epic.id}
          epic={epic}
          expanded={expandedEpics.has(epic.id)}
          onToggle={() => toggleEpic(epic.id)}
          onStoryClick={onStoryClick}
          onTaskClick={onTaskClick}
        />
      ))}
    </div>
  );
}
