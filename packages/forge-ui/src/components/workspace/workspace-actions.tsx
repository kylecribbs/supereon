"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import type { Workspace } from "@/types";
import { Play, Square, Trash2, Loader2 } from "lucide-react";

// ── Props ──

interface WorkspaceActionsProps {
  workspace: Workspace;
}

// ── Button styles ──

const actionButton =
  "inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-all disabled:opacity-50 disabled:pointer-events-none";

// ── Component ──

export function WorkspaceActions({ workspace }: WorkspaceActionsProps) {
  const router = useRouter();
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAction = useCallback(
    async (action: "start" | "stop" | "delete") => {
      setLoading(action);
      setError(null);

      try {
        const res = await fetch(`/api/workspaces/${workspace.id}/${action}`, {
          method: "POST",
        });

        if (!res.ok) {
          const body = await res.json().catch(() => null);
          throw new Error(
            body?.error?.message ?? `Failed to ${action} workspace`,
          );
        }

        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "An error occurred");
      } finally {
        setLoading(null);
      }
    },
    [workspace.id, router],
  );

  const handleDelete = useCallback(async () => {
    if (!confirm("Are you sure you want to delete this workspace?")) return;

    setLoading("delete");
    setError(null);

    try {
      const res = await fetch(`/api/workspaces/${workspace.id}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Failed to delete workspace");
      }

      router.push("/workspaces");
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setLoading(null);
    }
  }, [workspace.id, router]);

  const isDeleted = workspace.status === "deleted";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {/* Start button */}
        {(workspace.status === "stopped" ||
          workspace.status === "creating" ||
          workspace.status === "error") && (
          <button
            onClick={() => handleAction("start")}
            disabled={loading !== null || isDeleted}
            className={cn(
              actionButton,
              "border-green-500/30 text-green-400 hover:bg-green-500/10",
            )}
          >
            {loading === "start" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            Start
          </button>
        )}

        {/* Stop button */}
        {workspace.status === "running" && (
          <button
            onClick={() => handleAction("stop")}
            disabled={loading !== null || isDeleted}
            className={cn(
              actionButton,
              "border-yellow-500/30 text-yellow-400 hover:bg-yellow-500/10",
            )}
          >
            {loading === "stop" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Square className="h-4 w-4" />
            )}
            Stop
          </button>
        )}

        {/* Delete button */}
        {!isDeleted && (
          <button
            onClick={handleDelete}
            disabled={loading !== null}
            className={cn(
              actionButton,
              "border-red-500/30 text-red-400 hover:bg-red-500/10 ml-auto",
            )}
          >
            {loading === "delete" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
            Delete
          </button>
        )}
      </div>

      {error && (
        <p className="text-sm text-red-400">{error}</p>
      )}
    </div>
  );
}
