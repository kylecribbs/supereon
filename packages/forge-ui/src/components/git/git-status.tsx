"use client";

import { useState, useEffect, useCallback } from "react";
import {
  GitBranch,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

interface GitStatus {
  branch: string;
  ahead: number;
  behind: number;
  staged: number;
  unstaged: number;
  untracked: number;
  clean: boolean;
}

interface GitStatusIndicatorProps {
  workspaceId: string;
  onSync?: () => void;
}

export function GitStatusIndicator({ workspaceId, onSync }: GitStatusIndicatorProps) {
  const [status, setStatus] = useState<GitStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState<"push" | "pull" | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/git/status`);
      if (!res.ok) return;
      const json = await res.json();
      setStatus(json.data);
    } catch {
      // Best-effort
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 15000);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  const handlePush = async () => {
    setSyncing("push");
    try {
      await fetch(`/api/workspaces/${workspaceId}/git/push`, { method: "POST" });
      await fetchStatus();
      onSync?.();
    } catch {
      alert("Push failed");
    } finally {
      setSyncing(null);
    }
  };

  const handlePull = async () => {
    setSyncing("pull");
    try {
      await fetch(`/api/workspaces/${workspaceId}/git/pull`, { method: "POST" });
      await fetchStatus();
      onSync?.();
    } catch {
      alert("Pull failed");
    } finally {
      setSyncing(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" />
        <span>Git...</span>
      </div>
    );
  }

  if (!status) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <AlertCircle className="h-3 w-3" />
        <span>No git</span>
      </div>
    );
  }

  const totalChanges = status.staged + status.unstaged + status.untracked;

  return (
    <div className="flex items-center gap-2 text-xs">
      {/* Branch name */}
      <span className="flex items-center gap-1 rounded-md bg-secondary px-2 py-1 text-muted-foreground">
        <GitBranch className="h-3 w-3" />
        {status.branch}
      </span>

      {/* Changes */}
      {totalChanges > 0 ? (
        <span className="rounded-md bg-chart-5/10 px-2 py-1 text-chart-5">
          {totalChanges} change{totalChanges !== 1 ? "s" : ""}
        </span>
      ) : (
        <span className="flex items-center gap-1 text-chart-2">
          <CheckCircle2 className="h-3 w-3" />
          Clean
        </span>
      )}

      {/* Ahead/Behind */}
      {(status.ahead > 0 || status.behind > 0) && (
        <span className="flex items-center gap-1 text-muted-foreground">
          {status.ahead > 0 && (
            <span className="flex items-center gap-0.5">
              <ArrowUp className="h-3 w-3 text-chart-1" />
              {status.ahead}
            </span>
          )}
          {status.behind > 0 && (
            <span className="flex items-center gap-0.5">
              <ArrowDown className="h-3 w-3 text-chart-5" />
              {status.behind}
            </span>
          )}
        </span>
      )}

      {/* Sync buttons */}
      <div className="flex gap-0.5">
        <button
          onClick={handlePull}
          disabled={syncing !== null}
          className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
          title="Pull from remote"
        >
          {syncing === "pull" ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <ArrowDown className="h-3 w-3" />
          )}
        </button>
        <button
          onClick={handlePush}
          disabled={syncing !== null}
          className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
          title="Push to remote"
        >
          {syncing === "push" ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <ArrowUp className="h-3 w-3" />
          )}
        </button>
        <button
          onClick={fetchStatus}
          className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          title="Refresh status"
        >
          <RefreshCw className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
