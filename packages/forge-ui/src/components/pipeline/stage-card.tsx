"use client";

import {
  Play,
  Hammer,
  Shield,
  TestTube,
  Rocket,
  CheckCircle2,
  Loader2,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { PipelineStageInfo, StageStatus } from "@/types";

interface StageCardProps {
  stage: PipelineStageInfo;
}

const stageIcons: Record<string, React.ElementType> = {
  init: Play,
  build: Hammer,
  scan: Shield,
  test: TestTube,
  deploy: Rocket,
  verify: CheckCircle2,
};

type StatusConfigEntry = {
  color: string;
  bg: string;
  icon: React.ElementType;
  label: string;
};

const statusConfig: Record<StageStatus, StatusConfigEntry> = {
  success: {
    color: "text-green-400",
    bg: "bg-green-500/20",
    icon: CheckCircle2,
    label: "Passed",
  },
  running: {
    color: "text-yellow-400",
    bg: "bg-yellow-500/20",
    icon: Loader2,
    label: "Running",
  },
  failed: {
    color: "text-red-400",
    bg: "bg-red-500/20",
    icon: XCircle,
    label: "Failed",
  },
  pending: {
    color: "text-gray-500",
    bg: "bg-gray-500/10",
    icon: Play,
    label: "Pending",
  },
  skipped: {
    color: "text-gray-500",
    bg: "bg-gray-500/10",
    icon: Play,
    label: "Skipped",
  },
};

const envColors: Record<string, string> = {
  dev: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  staging: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  production: "bg-green-500/20 text-green-400 border-green-500/30",
};

export function StageCard({ stage }: StageCardProps) {
  const Icon = stageIcons[stage.name] ?? Play;
  const config: StatusConfigEntry = statusConfig[stage.status];
  const StatusIcon = config.icon;
  const envClass = envColors[stage.environment] ?? envColors.dev;

  const isRunning = stage.status === "running";

  return (
    <div
      className={cn(
        "flex w-44 flex-col items-center rounded-lg border border-border p-4 text-center transition-all",
        isRunning && "ring-2 ring-yellow-500/50",
      )}
    >
      {/* Stage Icon */}
      <div
        className={cn(
          "mb-2 flex h-10 w-10 items-center justify-center rounded-full",
          config.bg,
        )}
      >
        <Icon
          className={cn("h-5 w-5", config.color, isRunning && "animate-pulse")}
        />
      </div>

      {/* Stage Name */}
      <h3 className="text-sm font-medium capitalize text-foreground">
        {stage.name}
      </h3>

      {/* Environment Badge */}
      <span
        className={cn(
          "mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase",
          envClass,
        )}
      >
        {stage.environment}
      </span>

      {/* Status Indicator */}
      <div className="mt-2 flex items-center gap-1">
        <StatusIcon
          className={cn(
            "h-3.5 w-3.5",
            config.color,
            isRunning && "animate-spin",
          )}
        />
        <span className={cn("text-xs font-medium", config.color)}>
          {config.label}
        </span>
      </div>

      {/* Timestamps */}
      {stage.started_at && (
        <span className="mt-1 text-[10px] text-muted-foreground">
          Started: {new Date(stage.started_at).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
      )}
      {stage.completed_at && (
        <span className="text-[10px] text-muted-foreground">
          Done: {new Date(stage.completed_at).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
      )}
    </div>
  );
}
