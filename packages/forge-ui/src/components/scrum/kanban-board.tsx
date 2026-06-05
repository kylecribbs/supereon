"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { SCRUM_STATUS_CONFIG } from "./scrum-status";
import { StoryCard } from "./story-card";
import { TaskCard } from "./task-card";
import type { BoardSummary, Story, Task } from "@/types";

const COLUMNS: Array<{ status: keyof typeof SCRUM_STATUS_CONFIG; title: string }> = [
  { status: "backlog", title: "Backlog" },
  { status: "to_do", title: "To Do" },
  { status: "in_progress", title: "In Progress" },
  { status: "test", title: "Test" },
  { status: "human_review", title: "Review" },
  { status: "done", title: "Done" },
];

interface KanbanBoardProps {
  boardData: BoardSummary;
  onTaskClick?: (task: Task) => void;
  onStoryClick?: (story: Story) => void;
  className?: string;
}

export function KanbanBoard({
  boardData,
  onTaskClick,
  onStoryClick,
  className,
}: KanbanBoardProps) {
  // Flatten all stories and tasks from all epics
  const allStories = React.useMemo(() => {
    const stories: Array<Story & { epicId: string }> = [];
    for (const epic of boardData.epics) {
      for (const story of epic.stories ?? []) {
        stories.push({ ...story, epicId: epic.id });
      }
    }
    return stories;
  }, [boardData.epics]);

  const allTasks = React.useMemo(() => {
    const tasks: Array<Task & { storyId: string; epicId: string }> = [];
    for (const epic of boardData.epics) {
      for (const story of epic.stories ?? []) {
        for (const task of story.tasks ?? []) {
          tasks.push({ ...task, storyId: story.id, epicId: epic.id });
        }
      }
    }
    return tasks;
  }, [boardData.epics]);

  // Group items by status. We'll show stories in their column, and tasks in their column.
  // If a story has tasks, the story card goes in the story's status column,
  // and tasks go in their own status columns.
  const getColumnItems = (status: string) => {
    const storiesInColumn = allStories.filter((s) => s.status === status);
    const tasksInColumn = allTasks.filter((t) => t.status === status);
    return { stories: storiesInColumn, tasks: tasksInColumn };
  };

  return (
    <div className={cn("flex h-full gap-4 overflow-x-auto pb-2", className)}>
      {COLUMNS.map((col) => {
        const config = SCRUM_STATUS_CONFIG[col.status];
        const { stories, tasks } = getColumnItems(col.status);
        const count = stories.length + tasks.length;

        return (
          <div
            key={col.status}
            className="flex w-72 shrink-0 flex-col rounded-xl bg-muted/40 border border-border/40"
          >
            {/* Column header */}
            <div className="flex items-center justify-between px-3 py-2.5">
              <div className="flex items-center gap-2">
                <div
                  className={cn(
                    "h-2 w-2 rounded-full",
                    config.bgClass.replace("/10", ""),
                  )}
                />
                <span className="text-xs font-semibold text-foreground">
                  {col.title}
                </span>
              </div>
              <span className="rounded-md bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                {count}
              </span>
            </div>

            {/* Column content */}
            <div className="flex-1 space-y-2 overflow-y-auto px-2 pb-2">
              {count === 0 && (
                <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-border/60">
                  <span className="text-[11px] text-muted-foreground/60">
                    No items
                  </span>
                </div>
              )}

              {stories.map((story) => (
                <StoryCard
                  key={story.id}
                  story={story}
                  onClick={() => onStoryClick?.(story)}
                />
              ))}

              {tasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  compact
                  onClick={() => onTaskClick?.(task)}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
