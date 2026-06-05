"use client";

import * as React from "react";
import { Bot, User, Zap } from "lucide-react";
import { cn } from "@/lib/utils";

interface AgentBadgeProps {
  agentSlug?: string | null;
  agentOverride?: string | null;
  className?: string;
}

const AGENT_COLORS: Record<string, string> = {
  code: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800",
  ask: "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-200 dark:border-teal-800",
  research: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800",
  review: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800",
  test: "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-200 dark:border-violet-800",
  deploy: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800",
  docs: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-200 dark:border-cyan-800",
  default: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800",
};

function getAgentColor(slug: string): string {
  for (const key of Object.keys(AGENT_COLORS)) {
    if (slug.includes(key)) return AGENT_COLORS[key]!;
  }
  return AGENT_COLORS.default!;
}

function getAgentIcon(slug: string): React.ElementType {
  if (slug.includes("code")) return Zap;
  if (slug.includes("ask")) return Bot;
  return Bot;
}

export function AgentBadge({
  agentSlug,
  agentOverride,
  className,
}: AgentBadgeProps) {
  const display = agentOverride || agentSlug;
  if (!display) return null;

  const isOverride = !!agentOverride;
  const colorClass = getAgentColor(display);
  const Icon = getAgentIcon(display);

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
        colorClass,
        className,
      )}
    >
      {isOverride ? <User size={10} /> : <Icon size={10} />}
      <span className="capitalize">{display.replace(/-/g, " ")}</span>
      {isOverride && (
        <span className="opacity-60">(user)</span>
      )}
      {!isOverride && agentSlug && (
        <span className="opacity-60">(auto)</span>
      )}
    </span>
  );
}
