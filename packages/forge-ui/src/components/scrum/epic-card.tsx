"use client";

import * as React from "react";
import { ChevronRight, ChevronDown, Layers } from "lucide-react";
import { cn } from "@/lib/utils";
import { ScrumStatusBadge, SCRUM_STATUS_CONFIG } from "./scrum-status";
import { StoryCard } from "./story-card";
import { TaskCard } from "./task-card";
import type { Epic, Story, Task } from "@/types";

interface EpicCardProps {
  epic: Epic & { stories: Array<Story & { tasks: Task[] }> };
  expanded?: boolean;
  onToggle?: () => void;
  onStoryClick?: (story: Story) => void;
  onTaskClick?: (task: Task) => void;
  className?: string;
}

export function EpicCard({
  epic,
  expanded = false,
  onToggle,
  onStoryClick,
  onTaskClick,
  className,
}: EpicCardProps) {
  const statusConfig = SCRUM_STATUS_CONFIG[epic.status];
  const stories = epic.stories ?? [];
  const storyCount = stories.length;

  const allTasks = stories.flatMap((s) => s.tasks ?? []);
  const totalTasks = allTasks.length;
  const doneTasks = allTasks.filter((t) => t.status === "done").length;
  const progress = totalTasks > 0 ? (doneTasks / totalTasks) * 100 : 0;

  return (
    <div
      className={cn(
        "rounded-xl border border-border/60 bg-card transition-all",
        "border-l-[3px]",
        statusConfig.borderClass,
        className,
      )}
    >
      {/* Header */}
      <button
        onClick={onToggle}
        className="flex w-full items-center gap-3 p-4 text-left"
      >
        {expanded ? (
          <ChevronDown size={16} className="shrink-0 text-muted-foreground" />
        ) : (
          <ChevronRight size={16} className="shrink-0 text-muted-foreground" />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-sm font-semibold text-foreground">
              {epic.title}
            </h3>
            <ScrumStatusBadge status={epic.status} />
          </div>

          {epic.description && (
            <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
              {epic.description}
            </p>
          )}
        </div>

        <div className="shrink-0 flex flex-col items-end gap-1">
          <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
            <Layers size={10} />
            {storyCount} {storyCount === 1 ? "story" : "stories"}
          </span>
          {totalTasks > 0 && (
            <span className="text-[10px] text-muted-foreground">
              {doneTasks}/{totalTasks} tasks
            </span>
          )}
        </div>
      </button>

      {/* Progress bar */}
      {totalTasks > 0 && (
        <div className="px-4 pb-3">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-foreground/20 transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {/* Expanded stories */}
      {expanded && storyCount > 0 && (
        <div className="border-t border-border/40 px-4 py-3">
          <div className="space-y-3">
            {stories.map((story) => (
              <div key={story.id} className="pl-2">
                <StoryCard
                  story={story}
                  onClick={() => onStoryClick?.(story)}
                />
                {/* Tasks under story */}
                {(story.tasks ?? []).length > 0 && (
                  <div className="mt-2 ml-4 space-y-2 border-l-2 border-border/30 pl-3">
                    {(story.tasks ?? []).map((task) => (
                      <TaskCard
                        key={task.id}
                        task={task}
                        compact
                        onClick={() => onTaskClick?.(task)}
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {expanded && storyCount === 0 && (
        <div className="border-t border-border/40 px-4 py-6 text-center">
          <p className="text-xs text-muted-foreground">No stories yet</p>
        </div>
      )}
    </div>
  );
}
