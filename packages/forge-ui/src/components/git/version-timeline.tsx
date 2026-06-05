"use client";

import { useState, useEffect, useCallback } from "react";
import {
  GitCommitHorizontal,
  RotateCcw,
  Clock,
  Loader2,
  User,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface GitCommit {
  sha: string;
  shortSha: string;
  author: string;
  date: string;
  message: string;
  refs?: string;
}

interface VersionTimelineProps {
  workspaceId: string;
  branch?: string;
}

export function VersionTimeline({ workspaceId, branch }: VersionTimelineProps) {
  const [commits, setCommits] = useState<GitCommit[]>([]);
  const [loading, setLoading] = useState(true);
  const [reverting, setReverting] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(true);

  const fetchCommits = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      params.set("max_count", "30");
      if (branch) params.set("branch", branch);
      const res = await fetch(
        `/api/workspaces/${workspaceId}/git/log?${params.toString()}`,
      );
      if (!res.ok) return;
      const json = await res.json();
      setCommits(json.data ?? []);
    } catch (err) {
      console.error("Failed to load commits:", err);
    } finally {
      setLoading(false);
    }
  }, [workspaceId, branch]);

  useEffect(() => {
    fetchCommits();
  }, [fetchCommits]);

  const handleRevert = async (sha: string) => {
    if (!confirm(`Revert to commit ${sha.slice(0, 8)}? All changes after this commit will be lost.`)) return;
    setReverting(sha);
    try {
      const res = await fetch(
        `/api/workspaces/${workspaceId}/checkpoints/${sha}/revert`,
        { method: "POST" },
      );
      if (!res.ok) throw new Error("Revert failed");
      await fetchCommits();
    } catch (err) {
      console.error("Revert failed:", err);
      alert("Failed to revert. Check workspace status.");
    } finally {
      setReverting(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-4">
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-card">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between px-3 py-2 text-sm font-medium text-foreground hover:bg-accent"
      >
        <span className="flex items-center gap-2">
          <GitCommitHorizontal className="h-4 w-4" />
          Version History ({commits.length})
        </span>
      </button>

      {expanded && (
        <div className="max-h-80 overflow-y-auto">
          {commits.length === 0 ? (
            <p className="px-3 py-4 text-center text-xs text-muted-foreground">
              No commits yet.
            </p>
          ) : (
            commits.map((commit, idx) => (
              <div
                key={commit.sha}
                className="group flex items-start gap-3 border-t border-border px-3 py-2"
              >
                {/* Timeline dot */}
                <div className="mt-1 flex flex-col items-center">
                  <div
                    className={cn(
                      "h-3 w-3 rounded-full border-2",
                      idx === 0
                        ? "border-primary bg-primary"
                        : "border-border bg-card",
                    )}
                  />
                </div>

                {/* Commit info */}
                <div className="flex-1 min-w-0">
                  <p className="truncate text-xs font-medium text-foreground">
                    {commit.message}
                  </p>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <User className="h-3 w-3" />
                      {commit.author}
                    </span>
                    <span className="font-mono text-muted-foreground/60">
                      {commit.shortSha}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {new Date(commit.date).toLocaleDateString()}
                    </span>
                  </div>
                  {commit.refs && (
                    <span className="mt-0.5 inline-block rounded bg-primary/10 px-1.5 py-0.5 text-xs text-primary">
                      {commit.refs}
                    </span>
                  )}
                </div>

                {/* Revert button */}
                {idx > 0 && (
                  <button
                    onClick={() => handleRevert(commit.sha)}
                    disabled={reverting === commit.sha}
                    className="shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100 disabled:opacity-50"
                    title="Revert to this commit"
                  >
                    {reverting === commit.sha ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
