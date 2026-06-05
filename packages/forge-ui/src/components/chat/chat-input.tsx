"use client";

import { useState, useRef, useCallback, useEffect, type KeyboardEvent } from "react";
import { Send, Loader2, FileText, FolderOpen } from "lucide-react";
import { cn } from "@/lib/utils";

interface ChatInputProps {
  onSend: (message: string) => void;
  disabled?: boolean;
  workspaceId?: string;
}

interface MentionItem {
  type: "file" | "folder" | "git-changes" | "terminal";
  label: string;
  value: string;
}

const SPECIAL_MENTIONS: MentionItem[] = [
  { type: "git-changes", label: "@git-changes — Current git diff", value: "@git-changes" },
  { type: "terminal", label: "@terminal — Recent terminal output", value: "@terminal" },
];

export function ChatInput({ onSend, disabled, workspaceId }: ChatInputProps) {
  const [input, setInput] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionResults, setMentionResults] = useState<MentionItem[]>([]);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionStart, setMentionStart] = useState(-1);

  const adjustHeight = useCallback(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = "auto";
      textarea.style.height = `${Math.min(textarea.scrollHeight, 200)}px`;
    }
  }, []);

  // Detect @mentions
  const handleInputChange = useCallback(
    (value: string) => {
      setInput(value);
      adjustHeight();

      // Find the last @mention
      const cursorPos = textareaRef.current?.selectionStart ?? value.length;
      const textBeforeCursor = value.slice(0, cursorPos);
      const atIndex = textBeforeCursor.lastIndexOf("@");

      if (atIndex >= 0 && (atIndex === 0 || textBeforeCursor[atIndex - 1] === " " || textBeforeCursor[atIndex - 1] === "\n")) {
        const query = textBeforeCursor.slice(atIndex + 1);
        if (!query.includes(" ") && query.length < 50) {
          setMentionQuery(query);
          setMentionStart(atIndex);
          return;
        }
      }

      setMentionQuery(null);
      setMentionStart(-1);
    },
    [adjustHeight],
  );

  // Search files when mention query changes
  useEffect(() => {
    if (mentionQuery === null || !workspaceId) {
      setMentionResults([]);
      return;
    }

    const search = async () => {
      const results: MentionItem[] = [];

      // Add special mentions
      const specialMatches = SPECIAL_MENTIONS.filter((m) =>
        m.label.toLowerCase().includes(mentionQuery.toLowerCase()),
      );
      results.push(...specialMatches);

      // Search files
      if (mentionQuery.length >= 1) {
        try {
          const res = await fetch(
            `/api/workspaces/${workspaceId}/files?q=${encodeURIComponent(mentionQuery)}`,
          );
          if (res.ok) {
            const json = await res.json();
            const files: { path: string; type?: string }[] = json.data ?? [];
            for (const file of files.slice(0, 8)) {
              results.push({
                type: file.type === "directory" ? "folder" : "file",
                label: file.path,
                value: `@file:${file.path}`,
              });
            }
          }
        } catch {
          // File search is best-effort
        }
      }

      setMentionResults(results);
      setMentionIndex(0);
    };

    const timer = setTimeout(search, 200);
    return () => clearTimeout(timer);
  }, [mentionQuery, workspaceId]);

  const insertMention = useCallback(
    (mention: MentionItem) => {
      const before = input.slice(0, mentionStart);
      const after = input.slice(
        (textareaRef.current?.selectionStart ?? input.length),
      );
      const newInput = `${before}${mention.value} ${after}`;
      setInput(newInput);
      setMentionQuery(null);
      setMentionStart(-1);

      // Focus back on textarea
      requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    },
    [input, mentionStart],
  );

  const handleSend = useCallback(() => {
    const trimmed = input.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setInput("");
    setMentionQuery(null);
    // Reset textarea height
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  }, [input, disabled, onSend]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      // If mention dropdown is open, handle navigation
      if (mentionQuery !== null && mentionResults.length > 0) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setMentionIndex((prev) => (prev + 1) % mentionResults.length);
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          setMentionIndex((prev) =>
            prev === 0 ? mentionResults.length - 1 : prev - 1,
          );
          return;
        }
        if (e.key === "Tab" || e.key === "Enter") {
          e.preventDefault();
          const selected = mentionResults[mentionIndex];
          if (selected) insertMention(selected);
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          setMentionQuery(null);
          return;
        }
      }

      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend, mentionQuery, mentionResults, mentionIndex, insertMention],
  );

  const showMentions = mentionQuery !== null && mentionResults.length > 0;

  return (
    <div className="relative">
      {/* Mention dropdown */}
      {showMentions && (
        <div className="absolute bottom-full left-0 right-0 z-50 mb-1 max-h-48 overflow-y-auto rounded-lg border border-border bg-popover shadow-lg">
          {mentionResults.map((mention, idx) => (
            <button
              key={`${mention.type}-${mention.value}`}
              onClick={() => insertMention(mention)}
              className={cn(
                "flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors",
                "hover:bg-accent",
                idx === mentionIndex && "bg-accent",
              )}
            >
              {mention.type === "file" && <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
              {mention.type === "folder" && <FolderOpen className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
              {mention.type === "git-changes" && <span className="text-muted-foreground">🔀</span>}
              {mention.type === "terminal" && <span className="text-muted-foreground">💻</span>}
              <span className="truncate text-foreground">{mention.label}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex items-end gap-2 rounded-lg border border-border bg-background p-3">
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => handleInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type a message... (use @ to mention files)"
          rows={1}
          disabled={disabled}
          className={cn(
            "min-h-[40px] flex-1 resize-none bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground",
            "disabled:cursor-not-allowed disabled:opacity-50",
          )}
        />
        <button
          onClick={handleSend}
          disabled={disabled || !input.trim()}
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-md transition-colors",
            "bg-primary text-primary-foreground hover:bg-primary/90",
            "disabled:cursor-not-allowed disabled:opacity-40",
          )}
          aria-label="Send message"
        >
          {disabled ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </button>
      </div>
    </div>
  );
}
