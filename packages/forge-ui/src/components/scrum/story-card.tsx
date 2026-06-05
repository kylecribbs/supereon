"use client";

import * as React from "react";
import { Layers } from "lucide-react";
import { cn } from "@/lib/utils";
import { ScrumStatusBadge, ScrumStatusIcon, SCRUM_STATUS_CONFIG } from "./scrum-status";
import { AgentBadge } from "./agent-badge";
import type { Story } from "@/types";

interface StoryCardProps {
  story: Story;
  onClick?: () => void;
  className?: string;
}

export function StoryCard({ story, onClick, className }: StoryCardProps) {
  const statusConfig = SCRUM_STATUS_CONFIG[story.status];
  const tasks = story.tasks ?? [];
  const doneCount = tasks.filter((t) => t.status === "done").length;
  const totalCount = tasks.length;

  return (
    <div
      onClick={onClick}
      className={cn(
        "group cursor-pointer rounded-xl border border-border/60 bg-card p-4 transition-all",
        "hover:border-border hover:bg-card hover:shadow-sm",
        "border-l-[3px]",
        statusConfig.borderClass,
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">
          {story.title}
        </h3>
        <ScrumStatusIcon status={story.status} className="shrink-0 mt-0.5" />
      </div>

      {story.description && (
        <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">
          {story.description}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <ScrumStatusBadge status={story.status} />
        <AgentBadge
          agentSlug={story.agent_slug}
          agentOverride={story.agent_override}
        />
        {totalCount > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
            <Layers size={10} />
            {doneCount}/{totalCount}
          </span>
        )}
      </div>

      {totalCount > 0 && (
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-foreground/20 transition-all"
            style={{
              width: `${totalCount > 0 ? (doneCount / totalCount) * 100 : 0}%`,
            }}
          />
        </div>
      )}
    </div>
  );
}
