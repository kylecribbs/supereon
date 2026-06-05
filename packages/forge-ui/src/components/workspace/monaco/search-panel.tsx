"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X, ChevronRight, File as FileIcon } from "lucide-react";
import { getLanguageColor, basename } from "./helpers";
import type { SearchResults } from "./types";

interface SearchPanelProps {
  workspaceId: string;
  onClose: () => void;
  onOpenFileAtLine: (path: string, line: number) => void;
  theme: "dark" | "light";
}

export function SearchPanel({ workspaceId, onClose, onOpenFileAtLine, theme }: SearchPanelProps) {
  const [query, setQuery] = useState("");
  const [includeGlob, setIncludeGlob] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isDark = theme === "dark";
  const bg = isDark ? "#252526" : "#ffffff";
  const inputBg = isDark ? "#3c3c3c" : "#f3f3f3";
  const border = isDark ? "#3c3c3c" : "#cccccc";
  const text = isDark ? "#cccccc" : "#333333";
  const mutedText = isDark ? "#9ca3af" : "#666666";
  const lineHover = isDark ? "#2a2d2e" : "#f0f0f0";
  const matchHi = isDark ? "rgba(255, 215, 0, 0.25)" : "rgba(255, 215, 0, 0.4)";

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!query.trim()) {
      setResults(null);
      setError(null);
      return;
    }
    debounceRef.current = setTimeout(() => {
      runSearch();
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, includeGlob]);

  async function runSearch() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/search/grep`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pattern: query.trim(),
          include: includeGlob.trim() || undefined,
          maxResults: 200,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Search failed");
      }
      const data = await res.json();
      const matches = (data.matches || []).map((m: { file: string; line: number; text: string; matchStart?: number; matchEnd?: number }) => ({
        file: m.file,
        line: m.line,
        text: m.text,
        matchStart: m.matchStart,
        matchEnd: m.matchEnd,
      }));
      setResults({
        matches,
        truncated: data.truncated ?? false,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setLoading(false);
    }
  }

  // Group matches by file
  const grouped = new Map<string, typeof results extends null ? never : NonNullable<typeof results>["matches"]>();
  if (results) {
    for (const m of results.matches) {
      const arr = grouped.get(m.file) ?? [];
      arr.push(m);
      grouped.set(m.file, arr);
    }
  }

  function highlightLine(text: string, start?: number, end?: number): React.ReactNode {
    if (start === undefined || end === undefined) return text;
    return (
      <>
        {text.slice(0, start)}
        <span style={{ background: matchHi }}>{text.slice(start, end)}</span>
        {text.slice(end)}
      </>
    );
  }

  return (
    <div
      style={{
        background: bg,
        borderBottom: `1px solid ${border}`,
        display: "flex",
        flexDirection: "column",
        maxHeight: "40vh",
        flexShrink: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", padding: 8, gap: 6 }}>
        <Search size={14} style={{ color: mutedText }} />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onClose()}
          placeholder="Search in files..."
          style={{
            flex: 1,
            background: inputBg,
            border: `1px solid ${border}`,
            color: text,
            padding: "4px 8px",
            borderRadius: 3,
            outline: "none",
            fontSize: 13,
          }}
        />
        <input
          type="text"
          value={includeGlob}
          onChange={(e) => setIncludeGlob(e.target.value)}
          placeholder="include (e.g. *.ts)"
          style={{
            width: 140,
            background: inputBg,
            border: `1px solid ${border}`,
            color: text,
            padding: "4px 8px",
            borderRadius: 3,
            outline: "none",
            fontSize: 12,
          }}
        />
        <button onClick={onClose} title="Close" style={iconBtnStyle}>
          <X size={14} />
        </button>
      </div>
      <div style={{ overflowY: "auto", flex: 1, padding: "0 8px 8px" }}>
        {loading && (
          <div style={{ padding: 8, color: mutedText, fontSize: 12 }}>Searching...</div>
        )}
        {error && (
          <div style={{ padding: 8, color: "#f87171", fontSize: 12 }}>{error}</div>
        )}
        {results && results.matches.length === 0 && !loading && !error && (
          <div style={{ padding: 8, color: mutedText, fontSize: 12 }}>No results</div>
        )}
        {Array.from(grouped.entries()).map(([file, matches]) => (
          <div key={file} style={{ marginBottom: 6 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "4px 4px",
                fontSize: 12,
                color: text,
              }}
            >
              <FileIcon size={12} style={{ color: getLanguageColor(file) }} />
              <span>{basename(file)}</span>
              <span style={{ color: mutedText }}>
                <ChevronRight size={11} style={{ display: "inline", verticalAlign: "middle" }} />
                {file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : ""}
              </span>
              <span style={{ color: mutedText, marginLeft: "auto" }}>{matches.length}</span>
            </div>
            {matches.map((m, i) => (
              <div
                key={i}
                onClick={() => {
                  onOpenFileAtLine(m.file, m.line);
                  onClose();
                }}
                style={{
                  padding: "3px 8px 3px 24px",
                  fontSize: 12,
                  color: text,
                  fontFamily: "ui-monospace, monospace",
                  cursor: "pointer",
                  borderRadius: 3,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
                onMouseEnter={(e) => ((e.currentTarget as HTMLDivElement).style.background = lineHover)}
                onMouseLeave={(e) => ((e.currentTarget as HTMLDivElement).style.background = "transparent")}
              >
                <span style={{ color: mutedText, marginRight: 8 }}>{m.line}:</span>
                {highlightLine(m.text, m.matchStart, m.matchEnd)}
              </div>
            ))}
          </div>
        ))}
        {results && results.truncated && (
          <div style={{ padding: 8, color: mutedText, fontSize: 11 }}>
            Results truncated. Refine your search.
          </div>
        )}
      </div>
    </div>
  );
}

const iconBtnStyle: React.CSSProperties = {
  background: "transparent",
  border: "none",
  color: "inherit",
  padding: 4,
  cursor: "pointer",
  borderRadius: 3,
  display: "flex",
  alignItems: "center",
};
