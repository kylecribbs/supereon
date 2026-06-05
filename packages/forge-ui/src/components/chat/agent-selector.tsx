"use client";

import { useState, useRef, useEffect } from "react";
import { ChevronDown, Code, HelpCircle, ListChecks, Bug } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AgentMode } from "@/lib/ai-tools";

interface AgentSelectorProps {
  value: AgentMode;
  onChange: (mode: AgentMode) => void;
}

const modeIcons: Record<AgentMode, React.ComponentType<{ className?: string }>> = {
  code: Code,
  ask: HelpCircle,
  plan: ListChecks,
  debug: Bug,
};

const modeLabels: Record<AgentMode, { name: string; description: string }> = {
  code: { name: "Code", description: "Full access to edit files, run commands, deploy" },
  ask: { name: "Ask", description: "Read-only — answers questions without modifying code" },
  plan: { name: "Plan", description: "Break down tasks into steps, no code changes" },
  debug: { name: "Debug", description: "Focus on error analysis, log reading, fix suggestions" },
};

export function AgentSelector({ value, onChange }: AgentSelectorProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const currentIcon = modeIcons[value];
  const currentLabel = modeLabels[value];
  const Icon = currentIcon;

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className={cn(
          "flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium transition-colors",
          "hover:bg-accent text-foreground",
        )}
      >
        <Icon className="h-3.5 w-3.5" />
        <span>{currentLabel.name}</span>
        <ChevronDown className={cn("h-3 w-3 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="absolute bottom-full left-0 z-50 mb-1 w-64 rounded-lg border border-border bg-popover p-1 shadow-lg">
          {(Object.keys(modeLabels) as AgentMode[]).map((mode) => {
            const ModeIcon = modeIcons[mode];
            const label = modeLabels[mode];
            return (
              <button
                key={mode}
                onClick={() => {
                  onChange(mode);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors",
                  "hover:bg-accent",
                  value === mode && "bg-accent",
                )}
              >
                <ModeIcon className={cn("mt-0.5 h-4 w-4 shrink-0", value === mode ? "text-primary" : "text-muted-foreground")} />
                <div>
                  <div className="text-sm font-medium text-foreground">{label.name}</div>
                  <div className="text-xs text-muted-foreground">{label.description}</div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
