"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { File, Search, ChevronRight } from "lucide-react";
import { fuzzyMatch, basename, getLanguageColor } from "./helpers";
import type { FindFileResult } from "./types";

export interface CommandAction {
  id: string;
  label: string;
  shortcut?: string;
  run: () => void;
}

interface CommandPaletteProps {
  workspaceId: string;
  actions: CommandAction[];
  onClose: () => void;
  onOpenFile: (path: string) => void;
  theme: "dark" | "light";
}

type Mode = "files" | "commands";

export function CommandPalette({
  workspaceId,
  actions,
  onClose,
  onOpenFile,
  theme,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<Mode>("files");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [files, setFiles] = useState<FindFileResult[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cacheRef = useRef<{ ts: number; files: FindFileResult[] } | null>(null);

  const isDark = theme === "dark";
  const bg = isDark ? "#252526" : "#ffffff";
  const border = isDark ? "#3c3c3c" : "#cccccc";
  const inputBg = isDark ? "#3c3c3c" : "#f3f3f3";
  const text = isDark ? "#cccccc" : "#333333";
  const mutedText = isDark ? "#9ca3af" : "#666666";
  const selectedBg = isDark ? "#094771" : "#e5f3ff";
  const hoverBg = isDark ? "#2a2d2e" : "#f0f0f0";

  // Detect mode from query
  useEffect(() => {
    const trimmed = query.trimStart();
    if (trimmed.startsWith(">")) setMode("commands");
    else setMode("files");
    setSelectedIdx(0);
  }, [query]);

  // Load files (with caching)
  const loadFiles = useCallback(async () => {
    const now = Date.now();
    if (cacheRef.current && now - cacheRef.current.ts < 5000) {
      setFiles(cacheRef.current.files);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/search/find`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maxResults: 500 }),
      });
      if (!res.ok) return;
      const data = await res.json();
      const list = (data.files || []) as FindFileResult[];
      // Only files, not directories
      const onlyFiles = list.filter((f) => f.type !== "directory");
      cacheRef.current = { ts: now, files: onlyFiles };
      setFiles(onlyFiles);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    if (mode === "files") loadFiles();
  }, [mode, loadFiles]);

  // Filter results — normalize to a uniform shape
  type ScoredFile = { file: FindFileResult; score: number };
  const fileQuery = mode === "files" ? query.trim() : "";
  const filteredFiles: ScoredFile[] = fileQuery
    ? files
        .map((f): ScoredFile | null => {
          const matchBasename = fuzzyMatch(fileQuery, basename(f.path));
          const matchPath = fuzzyMatch(fileQuery, f.path);
          const best = matchBasename && matchPath
            ? (matchBasename.score > matchPath.score ? matchBasename : matchPath)
            : matchBasename || matchPath;
          if (!best) return null;
          return { file: f, score: best.score + (matchBasename ? 50 : 0) };
        })
        .filter((x): x is ScoredFile => x !== null)
        .sort((a, b) => b.score - a.score)
        .slice(0, 50)
    : files.slice(0, 50).map((f) => ({ file: f, score: 0 }));

  const filteredCommands = mode === "commands"
    ? actions.filter((a) => {
        const q = query.trim().slice(1).trim().toLowerCase();
        if (!q) return true;
        return a.label.toLowerCase().includes(q);
      })
    : [];

  const totalResults = mode === "files" ? filteredFiles.length : filteredCommands.length;

  // Keep selectedIdx in range
  useEffect(() => {
    if (selectedIdx >= totalResults) setSelectedIdx(Math.max(0, totalResults - 1));
  }, [totalResults, selectedIdx]);

  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Escape & global keys
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  function highlight(text: string, q: string): React.ReactNode {
    if (!q) return text;
    const match = fuzzyMatch(q, text);
    if (!match) return text;
    const result: React.ReactNode[] = [];
    let last = 0;
    for (const idx of match.indices) {
      if (idx > last) result.push(<span key={`p${last}`}>{text.slice(last, idx)}</span>);
      result.push(
        <span key={`m${idx}`} style={{ color: isDark ? "#4ec9b0" : "#0066b8", fontWeight: 600 }}>
          {text[idx]}
        </span>
      );
      last = idx + 1;
    }
    if (last < text.length) result.push(<span key="end">{text.slice(last)}</span>);
    return result;
  }

  function executeSelected() {
    if (mode === "files") {
      const f = filteredFiles[selectedIdx];
      if (f) {
        onOpenFile(f.file.path);
        onClose();
      }
    } else {
      const a = filteredCommands[selectedIdx];
      if (a) {
        onClose();
        // run after close so the modal unmounts before side effects
        setTimeout(() => a.run(), 0);
      }
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.5)",
        zIndex: 10000,
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        paddingTop: "12vh",
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(640px, 90vw)",
          background: bg,
          border: `1px solid ${border}`,
          borderRadius: 6,
          boxShadow: "0 20px 60px rgba(0,0,0,0.6)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          maxHeight: "70vh",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", padding: "10px 14px", borderBottom: `1px solid ${border}` }}>
          <Search size={16} style={{ color: mutedText, marginRight: 10 }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                executeSelected();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIdx((i) => Math.min(totalResults - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIdx((i) => Math.max(0, i - 1));
              }
            }}
            placeholder={
              mode === "files"
                ? "Search files by name (type > for commands)"
                : "Type a command name..."
            }
            style={{
              flex: 1,
              background: "transparent",
              border: "none",
              outline: "none",
              color: text,
              fontSize: 14,
              fontFamily: "inherit",
            }}
          />
          {loading && (
            <span style={{ fontSize: 11, color: mutedText }}>Loading...</span>
          )}
        </div>
        <div style={{ overflowY: "auto", flex: 1, padding: "4px 0" }}>
          {mode === "files" && filteredFiles.length === 0 && !loading && (
            <div style={{ padding: 20, textAlign: "center", color: mutedText, fontSize: 13 }}>
              {fileQuery ? "No matching files" : "No files"}
            </div>
          )}
          {mode === "commands" && filteredCommands.length === 0 && (
            <div style={{ padding: 20, textAlign: "center", color: mutedText, fontSize: 13 }}>
              No matching commands
            </div>
          )}
          {mode === "files" &&
            filteredFiles.map((f, i) => {
              const file = f.file;
              const dirPath = file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "";
              return (
                <div
                  key={file.path}
                  onClick={() => {
                    onOpenFile(file.path);
                    onClose();
                  }}
                  onMouseEnter={() => setSelectedIdx(i)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "8px 14px",
                    cursor: "pointer",
                    background: i === selectedIdx ? selectedBg : "transparent",
                  }}
                >
                  <File size={14} style={{ color: getLanguageColor(file.path), flexShrink: 0 }} />
                  <span style={{ color: text }}>{highlight(basename(file.path), fileQuery)}</span>
                  {dirPath && (
                    <span style={{ color: mutedText, fontSize: 12 }}>
                      <ChevronRight size={11} style={{ display: "inline", verticalAlign: "middle" }} />
                      {dirPath}
                    </span>
                  )}
                </div>
              );
            })}
          {mode === "commands" &&
            filteredCommands.map((a, i) => (
              <div
                key={a.id}
                onClick={() => {
                  onClose();
                  setTimeout(() => a.run(), 0);
                }}
                onMouseEnter={() => setSelectedIdx(i)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "8px 14px",
                  cursor: "pointer",
                  background: i === selectedIdx ? selectedBg : "transparent",
                }}
              >
                <span style={{ flex: 1, color: text }}>{a.label}</span>
                {a.shortcut && (
                  <span style={{ fontSize: 11, color: mutedText }}>{a.shortcut}</span>
                )}
              </div>
            ))}
        </div>
        <div
          style={{
            padding: "6px 14px",
            fontSize: 11,
            color: mutedText,
            borderTop: `1px solid ${border}`,
            display: "flex",
            justifyContent: "space-between",
          }}
        >
          <span>
            <span style={{ background: inputBg, padding: "1px 5px", borderRadius: 3 }}>&gt;</span> for commands
          </span>
          <span>
            <span style={{ background: inputBg, padding: "1px 5px", borderRadius: 3 }}>↑↓</span> navigate
            <span style={{ marginLeft: 8, background: inputBg, padding: "1px 5px", borderRadius: 3 }}>↵</span> select
          </span>
          {hoverBg && null}
        </div>
      </div>
    </div>
  );
}
