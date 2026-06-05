"use client";

import { useState, useCallback } from "react";
import {
  GitCommitHorizontal,
  Plus,
  Loader2,
  Check,
} from "lucide-react";

interface GitCommit {
  sha: string;
  shortSha: string;
  author: string;
  date: string;
  message: string;
}

interface CommitDialogProps {
  workspaceId: string;
  onCommitted?: () => void;
}

export function CommitDialog({ workspaceId, onCommitted }: CommitDialogProps) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [committing, setCommitting] = useState(false);
  const [lastCommit, setLastCommit] = useState<GitCommit | null>(null);

  const handleCommit = useCallback(async () => {
    if (!message.trim()) return;
    setCommitting(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/git/commit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: message.trim() }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error ?? "Commit failed");
      }
      const json = await res.json();
      setLastCommit(json.data);
      setMessage("");
      onCommitted?.();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Commit failed");
    } finally {
      setCommitting(false);
    }
  }, [workspaceId, message, onCommitted]);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
      >
        <Plus className="h-3.5 w-3.5" />
        Commit
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-lg border border-border bg-card shadow-xl">
            <div className="flex items-center gap-2 border-b border-border px-4 py-3">
              <GitCommitHorizontal className="h-5 w-5 text-primary" />
              <h2 className="text-sm font-semibold text-foreground">Commit Changes</h2>
            </div>

            <div className="space-y-4 p-4">
              {/* Commit message */}
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Commit Message
                </label>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe your changes..."
                  rows={3}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring resize-none"
                  autoFocus
                />
              </div>

              {/* Last commit info */}
              {lastCommit && (
                <div className="flex items-center gap-2 rounded-md bg-green-500/10 px-3 py-2 text-xs text-green-400">
                  <Check className="h-4 w-4" />
                  <span>
                    Committed as <span className="font-mono">{lastCommit.shortSha}</span>
                  </span>
                </div>
              )}

              {/* Actions */}
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setOpen(false)}
                  className="rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground"
                >
                  Close
                </button>
                <button
                  onClick={handleCommit}
                  disabled={committing || !message.trim()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {committing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <GitCommitHorizontal className="h-3.5 w-3.5" />
                  )}
                  Commit
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
