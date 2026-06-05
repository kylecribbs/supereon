"use client";

import * as React from "react";
import {
  Inbox,
  CircleDot,
  Loader2,
  FlaskConical,
  Eye,
  CheckCircle2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import type { ScrumStatus } from "@/types";

export interface ScrumStatusConfig {
  label: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  icon: React.ElementType;
  iconClass?: string;
}

export const SCRUM_STATUS_CONFIG: Record<ScrumStatus, ScrumStatusConfig> = {
  backlog: {
    label: "Backlog",
    bgClass: "bg-zinc-500/10",
    textClass: "text-zinc-600 dark:text-zinc-400",
    borderClass: "border-l-zinc-400",
    icon: Inbox,
  },
  to_do: {
    label: "To Do",
    bgClass: "bg-sky-500/10",
    textClass: "text-sky-600 dark:text-sky-400",
    borderClass: "border-l-sky-400",
    icon: CircleDot,
  },
  in_progress: {
    label: "In Progress",
    bgClass: "bg-amber-500/10",
    textClass: "text-amber-600 dark:text-amber-400",
    borderClass: "border-l-amber-400",
    icon: Loader2,
    iconClass: "animate-spin",
  },
  test: {
    label: "Test",
    bgClass: "bg-violet-500/10",
    textClass: "text-violet-600 dark:text-violet-400",
    borderClass: "border-l-violet-400",
    icon: FlaskConical,
  },
  human_review: {
    label: "Review",
    bgClass: "bg-orange-500/10",
    textClass: "text-orange-600 dark:text-orange-400",
    borderClass: "border-l-orange-400",
    icon: Eye,
  },
  done: {
    label: "Done",
    bgClass: "bg-emerald-500/10",
    textClass: "text-emerald-600 dark:text-emerald-400",
    borderClass: "border-l-emerald-400",
    icon: CheckCircle2,
  },
};

interface ScrumStatusBadgeProps {
  status: ScrumStatus;
  className?: string;
}

export function ScrumStatusBadge({ status, className }: ScrumStatusBadgeProps) {
  const config = SCRUM_STATUS_CONFIG[status];
  return (
    <Badge
      variant="outline"
      className={cn(
        "border-0 px-2 py-0.5 text-[11px] font-medium",
        config.bgClass,
        config.textClass,
        className,
      )}
    >
      {config.label}
    </Badge>
  );
}

interface ScrumStatusIconProps {
  status: ScrumStatus;
  className?: string;
  size?: number;
}

export function ScrumStatusIcon({
  status,
  className,
  size = 14,
}: ScrumStatusIconProps) {
  const config = SCRUM_STATUS_CONFIG[status];
  const Icon = config.icon;
  return (
    <Icon
      size={size}
      className={cn(config.textClass, config.iconClass, className)}
    />
  );
}
