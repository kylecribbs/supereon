"use client";

import { cn } from "@/lib/utils";
import type { ChatMessage } from "@/types";

interface MessageBubbleProps {
  message: ChatMessage;
}

export function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === "user";
  const isAssistant = message.role === "assistant";
  const isSystem = message.role === "system";

  return (
    <div
      className={cn(
        "flex w-full",
        isUser && "justify-end",
        isAssistant && "justify-start",
        isSystem && "justify-center",
      )}
    >
      <div
        className={cn(
          "max-w-[80%] rounded-lg px-4 py-2.5",
          isUser &&
            "bg-primary text-primary-foreground rounded-br-sm",
          isAssistant &&
            "bg-muted text-foreground rounded-bl-sm",
          isSystem &&
            "bg-transparent text-muted-foreground text-center text-sm italic",
        )}
      >
        <div className="prose prose-sm prose-invert max-w-none">
          <RenderContent content={message.content} />
        </div>
        {message.timestamp && (
          <div
            className={cn(
              "mt-1 text-xs",
              isUser ? "text-primary-foreground/60" : "text-muted-foreground/60",
            )}
          >
            {new Date(message.timestamp).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function RenderContent({ content }: { content: string }) {
  // Simple markdown-lite rendering
  const lines = content.split("\n");
  const elements: React.ReactNode[] = [];
  let inCodeBlock = false;
  let codeBlockContent = "";
  let codeBlockLang = "";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";

    if (line.startsWith("```")) {
      if (inCodeBlock) {
        elements.push(
          <pre
            key={`code-${i}`}
            className="my-2 overflow-x-auto rounded bg-black/40 p-3 text-sm font-mono"
            data-language={codeBlockLang || undefined}
          >
            <code>{codeBlockContent}</code>
          </pre>,
        );
        codeBlockContent = "";
        codeBlockLang = "";
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
        codeBlockLang = line.slice(3).trim();
      }
      continue;
    }

    if (inCodeBlock) {
      codeBlockContent += (codeBlockContent ? "\n" : "") + line;
      continue;
    }

    if (line.trim() === "") {
      elements.push(<div key={`empty-${i}`} className="h-2" />);
      continue;
    }

    // Inline formatting
    const rendered = renderInline(line);
    elements.push(
      <p key={`p-${i}`} className="my-1">
        {rendered}
      </p>,
    );
  }

  // Handle unclosed code block
  if (inCodeBlock && codeBlockContent) {
    elements.push(
      <pre key="code-close" className="my-2 overflow-x-auto rounded bg-black/40 p-3 text-sm font-mono">
        <code>{codeBlockContent}</code>
      </pre>,
    );
  }

  return <>{elements}</>;
}

function renderInline(text: string): React.ReactNode {
  // Bold: **text** or __text__
  // Links: [text](url)
  // Code: `code`

  const parts: React.ReactNode[] = [];
  let remaining = text;
  let key = 0;

  while (remaining.length > 0) {
    // Bold
    const boldMatch = remaining.match(/\*\*(.+?)\*\*/);
    if (boldMatch && boldMatch.index !== undefined) {
      if (boldMatch.index > 0) {
        parts.push(remaining.slice(0, boldMatch.index));
      }
      parts.push(<strong key={key++}>{boldMatch[1]}</strong>);
      remaining = remaining.slice(boldMatch.index + boldMatch[0].length);
      continue;
    }

    // Inline code
    const codeMatch = remaining.match(/`(.+?)`/);
    if (codeMatch && codeMatch.index !== undefined) {
      if (codeMatch.index > 0) {
        parts.push(remaining.slice(0, codeMatch.index));
      }
      parts.push(
        <code key={key++} className="rounded bg-black/30 px-1 py-0.5 font-mono text-sm">
          {codeMatch[1]}
        </code>,
      );
      remaining = remaining.slice(codeMatch.index + codeMatch[0].length);
      continue;
    }

    // Links
    const linkMatch = remaining.match(/\[(.+?)\]\((.+?)\)/);
    if (linkMatch && linkMatch.index !== undefined) {
      if (linkMatch.index > 0) {
        parts.push(remaining.slice(0, linkMatch.index));
      }
      parts.push(
        <a
          key={key++}
          href={linkMatch[2]}
          className="text-blue-400 underline hover:text-blue-300"
          target="_blank"
          rel="noopener noreferrer"
        >
          {linkMatch[1]}
        </a>,
      );
      remaining = remaining.slice(linkMatch.index + linkMatch[0].length);
      continue;
    }

    parts.push(remaining);
    break;
  }

  return <>{parts}</>;
}
