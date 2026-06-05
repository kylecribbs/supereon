"use client";

import { useState } from "react";
import { HelpCircle, X, Send, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PendingQuestion } from "@/hooks/use-chat-stream";

interface QuestionSidebarProps {
  questions: PendingQuestion[];
  onAnswer: (questionId: string, answer: string) => void;
  onDismiss: (questionId: string) => void;
}

export function QuestionSidebar({
  questions,
  onAnswer,
  onDismiss,
}: QuestionSidebarProps) {
  if (questions.length === 0) return null;

  return (
    <div className="w-80 border-l border-border bg-card flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="border-b border-border px-4 py-3 flex items-center gap-2 bg-primary/5">
        <HelpCircle className="h-4 w-4 text-primary" />
        <h3 className="text-sm font-semibold">Questions</h3>
        <span className="ml-auto text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full">
          {questions.length}
        </span>
      </div>

      {/* Question cards */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {questions.map((q, idx) => (
          <QuestionCard
            key={q.id}
            question={q}
            number={idx + 1}
            onAnswer={(answer) => onAnswer(q.id, answer)}
            onDismiss={() => onDismiss(q.id)}
          />
        ))}
      </div>
    </div>
  );
}

// ── Individual Question Card ──

interface QuestionCardProps {
  question: PendingQuestion;
  number: number;
  onAnswer: (answer: string) => void;
  onDismiss: () => void;
}

function QuestionCard({ question, number, onAnswer, onDismiss }: QuestionCardProps) {
  const [customText, setCustomText] = useState("");
  const [hoveredOption, setHoveredOption] = useState<string | null>(null);

  const handleOptionClick = (option: string) => {
    onAnswer(option);
  };

  const handleCustomSubmit = () => {
    const text = customText.trim();
    if (!text) return;
    onAnswer(text);
  };

  return (
    <div className="rounded-lg border border-border bg-background shadow-sm overflow-hidden">
      {/* Question header */}
      <div className="flex items-start gap-2 px-3 pt-3 pb-2">
        <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary mt-0.5">
          {number}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium leading-snug">{question.question}</p>
          {question.context && (
            <p className="text-[11px] text-muted-foreground mt-1 italic">
              {question.context}
            </p>
          )}
        </div>
        <button
          onClick={onDismiss}
          className="text-muted-foreground hover:text-foreground transition-colors p-0.5"
          aria-label="Dismiss question"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Options */}
      {question.options.length > 0 && (
        <div className="px-3 pb-2 space-y-1.5">
          {question.options.map((option, i) => (
            <button
              key={i}
              onClick={() => handleOptionClick(option)}
              onMouseEnter={() => setHoveredOption(option)}
              onMouseLeave={() => setHoveredOption(null)}
              className={cn(
                "w-full text-left text-xs rounded-md px-3 py-2 border transition-all",
                "hover:border-primary hover:bg-primary/5 hover:scale-[1.02] active:scale-[0.98]",
                hoveredOption === option
                  ? "border-primary bg-primary/5"
                  : "border-border bg-background",
              )}
            >
              {option}
            </button>
          ))}
        </div>
      )}

      {/* Custom answer input */}
      {question.allowsCustom && (
        <div className="border-t border-border px-3 py-2 bg-muted/30">
          <div className="flex items-center gap-1.5">
            <MessageSquare className="h-3 w-3 text-muted-foreground shrink-0" />
            <input
              type="text"
              value={customText}
              onChange={(e) => setCustomText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleCustomSubmit();
                }
              }}
              placeholder="Or type your own answer..."
              className="flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground/60 min-w-0"
            />
            <button
              onClick={handleCustomSubmit}
              disabled={!customText.trim()}
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-primary disabled:opacity-30 hover:bg-primary/10 transition-colors"
              aria-label="Send custom answer"
            >
              <Send className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
