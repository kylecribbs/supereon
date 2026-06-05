"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import {
  ClipboardList,
  HelpCircle,
  Hammer,
  Sparkles,
  Play,
  Pause,
  Activity,
  CheckCircle,
  XCircle,
  ArrowUp,
  UserPlus,
  Minimize2,
  RotateCcw,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { filterSlashCommands, type SlashCommandDef } from "@/lib/slash-command-registry";

// Icon map — centralize so the registry can reference by string name
const ICON_MAP: Record<string, LucideIcon> = {
  ClipboardList,
  HelpCircle,
  Hammer,
  Sparkles,
  Play,
  Pause,
  Activity,
  CheckCircle,
  XCircle,
  ArrowUp,
  UserPlus,
  Minimize2,
  RotateCcw,
  Zap,
};

interface SlashCommandMenuProps {
  input: string;
  onSelect: (command: string) => void;
  onDismiss: () => void;
}

export function SlashCommandMenu({ input, onSelect, onDismiss }: SlashCommandMenuProps) {
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => filterSlashCommands(input), [input]);

  // Reset highlight when filter changes
  useEffect(() => {
    setHighlightedIndex(0);
  }, [input]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (filtered.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightedIndex((prev) => Math.min(prev + 1, filtered.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightedIndex((prev) => Math.max(prev - 1, 0));
      } else if (e.key === "Enter" && filtered[highlightedIndex]) {
        // Only intercept Enter if the menu has a selection
        e.preventDefault();
        e.stopPropagation();
        onSelect(filtered[highlightedIndex].command);
      } else if (e.key === "Escape") {
        onDismiss();
      }
    };

    // Capture phase so we fire before the input's own keydown
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [filtered, highlightedIndex, onSelect, onDismiss]);

  if (filtered.length === 0) return null;

  return (
    <div
      ref={menuRef}
      className="absolute bottom-full left-0 right-0 mb-2 max-h-72 overflow-y-auto rounded-lg border border-border bg-popover shadow-lg z-50"
    >
      <div className="px-3 py-1.5 text-[10px] font-medium text-muted-foreground border-b border-border bg-muted/50">
        Slash Commands
      </div>
      <div className="py-1">
        {filtered.map((cmd, i) => (
          <CommandRow
            key={cmd.command}
            cmd={cmd}
            highlighted={i === highlightedIndex}
            onClick={() => onSelect(cmd.command)}
            onMouseEnter={() => setHighlightedIndex(i)}
          />
        ))}
      </div>
    </div>
  );
}

function CommandRow({
  cmd,
  highlighted,
  onClick,
  onMouseEnter,
}: {
  cmd: SlashCommandDef;
  highlighted: boolean;
  onClick: () => void;
  onMouseEnter: () => void;
}) {
  const Icon = ICON_MAP[cmd.icon] || Sparkles;

  return (
    <button
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      className={cn(
        "flex w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors",
        highlighted ? "bg-accent" : "hover:bg-accent/50",
      )}
    >
      <div className={cn(
        "flex h-7 w-7 shrink-0 items-center justify-center rounded-md",
        highlighted ? "bg-primary/15" : "bg-muted",
      )}>
        <Icon className={cn("h-3.5 w-3.5", highlighted ? "text-primary" : "text-muted-foreground")} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-xs font-medium">{cmd.command}</span>
          {cmd.usage && (
            <span className="text-[10px] text-muted-foreground truncate">
              {cmd.usage.replace(cmd.command, "").trim()}
            </span>
          )}
        </div>
        <div className="text-[11px] text-muted-foreground truncate">
          {cmd.description}
        </div>
      </div>
    </button>
  );
}
