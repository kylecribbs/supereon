"use client";

import { useState, useEffect, useCallback } from "react";
import { FileText, X, Plus, Loader2, Hash } from "lucide-react";
import { cn } from "@/lib/utils";

interface ContextFile {
  path: string;
  language?: string;
  size?: number;
}

interface ContextManagerProps {
  workspaceId: string;
  contextFiles: ContextFile[];
  onAddFile: (path: string) => void;
  onRemoveFile: (path: string) => void;
  tokenUsage?: number;
  tokenLimit?: number;
}

export function ContextManager({
  workspaceId,
  contextFiles,
  onAddFile,
  onRemoveFile,
  tokenUsage = 0,
  tokenLimit = 128000,
}: ContextManagerProps) {
  const [expanded, setExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);

  const searchFiles = useCallback(
    async (query: string) => {
      if (!query || query.length < 2) {
        setSearchResults([]);
        return;
      }
      setSearching(true);
      try {
        const res = await fetch(
          `/api/workspaces/${workspaceId}/files?q=${encodeURIComponent(query)}`,
        );
        if (!res.ok) return;
        const json = await res.json();
        setSearchResults((json.data ?? []).map((f: any) => f.path));
      } catch (err) {
        console.error("File search failed:", err);
      } finally {
        setSearching(false);
      }
    },
    [workspaceId],
  );

  useEffect(() => {
    const timer = setTimeout(() => searchFiles(searchQuery), 300);
    return () => clearTimeout(timer);
  }, [searchQuery, searchFiles]);

  const tokenPercentage = Math.min((tokenUsage / tokenLimit) * 100, 100);

  return (
    <div className="rounded-lg border border-border bg-card">
      {/* Header */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between px-3 py-2 text-sm hover:bg-accent"
      >
        <span className="flex items-center gap-2 text-foreground">
          <FileText className="h-4 w-4" />
          Context ({contextFiles.length} files)
        </span>
        <div className="flex items-center gap-2">
          {/* Token usage bar */}
          <div className="hidden sm:flex items-center gap-1.5">
            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  tokenPercentage < 50 && "bg-chart-2",
                  tokenPercentage >= 50 && tokenPercentage < 80 && "bg-chart-1",
                  tokenPercentage >= 80 && "bg-chart-5",
                )}
                style={{ width: `${tokenPercentage}%` }}
              />
            </div>
            <span className="text-xs text-muted-foreground">
              {Math.round(tokenUsage / 1000)}k / {Math.round(tokenLimit / 1000)}k
            </span>
          </div>
        </div>
      </button>

      {expanded && (
        <div className="border-t border-border p-3 space-y-3">
          {/* Current context files */}
          {contextFiles.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {contextFiles.map((file) => (
                <span
                  key={file.path}
                  className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground"
                >
                  <FileText className="h-3 w-3" />
                  <span className="max-w-[150px] truncate">{file.path}</span>
                  <button
                    onClick={() => onRemoveFile(file.path)}
                    className="hover:text-destructive"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Search and add files */}
          <div className="relative">
            <Hash className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search files to add..."
              className="w-full rounded-md border border-border bg-background pl-8 pr-3 py-1.5 text-xs text-foreground outline-none focus:ring-2 focus:ring-ring"
            />
            {searching && (
              <Loader2 className="absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />
            )}
          </div>

          {/* Search results */}
          {searchResults.length > 0 && (
            <div className="max-h-32 overflow-y-auto rounded-md border border-border">
              {searchResults
                .filter((path) => !contextFiles.some((f) => f.path === path))
                .slice(0, 10)
                .map((path) => (
                  <button
                    key={path}
                    onClick={() => {
                      onAddFile(path);
                      setSearchQuery("");
                      setSearchResults([]);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-foreground hover:bg-accent"
                  >
                    <Plus className="h-3 w-3 text-muted-foreground" />
                    <span className="truncate">{path}</span>
                  </button>
                ))}
            </div>
          )}

          {contextFiles.length === 0 && (
            <p className="text-xs text-muted-foreground text-center">
              No files in context. Search above or use @mentions in chat to add files.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
