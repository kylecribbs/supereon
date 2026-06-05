"use client";

import { useState, useEffect, useCallback } from "react";
import { GitCommit, RotateCcw, Clock, Loader2, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/utils";

interface Checkpoint {
  id: string;
  workspace_id: string;
  session_id: string | null;
  message_id: string | null;
  git_commit_sha: string;
  description: string | null;
  created_at: string;
}

interface CheckpointTimelineProps {
  workspaceId: string;
  sessionId?: string;
}

export function CheckpointTimeline({ workspaceId, sessionId }: CheckpointTimelineProps) {
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [reverting, setReverting] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(true);

  const fetchCheckpoints = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (sessionId) params.set("session_id", sessionId);
      const res = await fetch(
        `/api/workspaces/${workspaceId}/checkpoints?${params.toString()}`,
      );
      if (!res.ok) return;
      const json = await res.json();
      setCheckpoints(json.data ?? []);
    } catch (err) {
      console.error("Failed to load checkpoints:", err);
    } finally {
      setLoading(false);
    }
  }, [workspaceId, sessionId]);

  useEffect(() => {
    fetchCheckpoints();
  }, [fetchCheckpoints]);

  const handleRevert = async (checkpointId: string) => {
    if (!confirm("Revert to this checkpoint? Any unsaved changes will be lost.")) return;
    setReverting(checkpointId);
    try {
      const res = await fetch(
        `/api/workspaces/${workspaceId}/checkpoints/${checkpointId}/revert`,
        { method: "POST" },
      );
      if (!res.ok) throw new Error("Revert failed");
      const json = await res.json();
      alert(json.data?.message ?? "Reverted successfully");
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

  if (checkpoints.length === 0) {
    return (
      <div className="px-3 py-4 text-center text-xs text-muted-foreground">
        No checkpoints yet. They are created automatically when the AI makes changes.
      </div>
    );
  }

  return (
    <div>
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between px-3 py-2 text-sm font-medium text-foreground hover:bg-accent"
      >
        <span className="flex items-center gap-2">
          <GitCommit className="h-4 w-4" />
          Checkpoints ({checkpoints.length})
        </span>
        <ChevronRight className={cn("h-4 w-4 transition-transform", expanded && "rotate-90")} />
      </button>

      {expanded && (
        <div className="max-h-64 overflow-y-auto">
          {checkpoints.map((cp) => (
            <div
              key={cp.id}
              className="group flex items-start gap-2 border-t border-border px-3 py-2"
            >
              <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
                <div className="h-2 w-2 rounded-full bg-chart-1" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="truncate text-xs font-medium text-foreground">
                  {cp.description ?? cp.git_commit_sha.slice(0, 8)}
                </p>
                <p className="text-xs text-muted-foreground">
                  <Clock className="mr-1 inline h-3 w-3" />
                  {formatDate(cp.created_at)}
                </p>
              </div>
              <button
                onClick={() => handleRevert(cp.id)}
                disabled={reverting === cp.id}
                className="shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100 disabled:opacity-50"
                title="Revert to this checkpoint"
              >
                {reverting === cp.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
