"use client";

import { ClipboardList, HelpCircle, Hammer } from "lucide-react";
import { cn } from "@/lib/utils";
import { CHAT_MODES, type ChatMode } from "@/lib/chat-modes";

const ICONS = { ClipboardList, HelpCircle, Hammer };

interface ModeSwitcherProps {
  mode: ChatMode;
  onChange: (mode: ChatMode) => void;
  disabled?: boolean;
}

export function ModeSwitcher({ mode, onChange, disabled }: ModeSwitcherProps) {
  const modes = Object.values(CHAT_MODES);

  return (
    <div className="flex items-center gap-1 border-b border-border px-4 py-2 bg-muted/30">
      {modes.map((m) => {
        const Icon = ICONS[m.icon as keyof typeof ICONS] || Hammer;
        const active = mode === m.mode;
        return (
          <button
            key={m.mode}
            onClick={() => onChange(m.mode)}
            disabled={disabled}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-all",
              "disabled:opacity-50 disabled:cursor-not-allowed",
              active
                ? cn(m.color.activeBg, m.color.activeText, "shadow-sm")
                : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
            )}
            title={m.description}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{m.label}</span>
          </button>
        );
      })}
      {/* Mode description hint */}
      <span className="ml-2 text-[11px] text-muted-foreground truncate">
        {CHAT_MODES[mode].description}
      </span>
    </div>
  );
}
