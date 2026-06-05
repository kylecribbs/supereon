"use client";

import { useState, useEffect, useCallback } from "react";
import {
  GitBranch,
  Plus,
  SwitchCamera,
  Trash2,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Branch {
  name: string;
  current: boolean;
  lastCommit: string;
  lastCommitDate: string;
}

interface BranchManagerProps {
  workspaceId: string;
}

export function BranchManager({ workspaceId }: BranchManagerProps) {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [newBranchName, setNewBranchName] = useState("");
  const [operating, setOperating] = useState<string | null>(null);

  const fetchBranches = useCallback(async () => {
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/git/branches`);
      if (!res.ok) return;
      const json = await res.json();
      setBranches(json.data ?? []);
    } catch (err) {
      console.error("Failed to load branches:", err);
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    fetchBranches();
  }, [fetchBranches]);

  const handleCreate = async () => {
    if (!newBranchName.trim()) return;
    setOperating("create");
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/git/branches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newBranchName.trim(), action: "create" }),
      });
      if (!res.ok) throw new Error("Failed to create branch");
      setShowCreate(false);
      setNewBranchName("");
      await fetchBranches();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to create branch");
    } finally {
      setOperating(null);
    }
  };

  const handleSwitch = async (name: string) => {
    if (!confirm(`Switch to branch "${name}"? Any uncommitted changes will be preserved.`)) return;
    setOperating(name);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/git/branches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, action: "switch" }),
      });
      if (!res.ok) throw new Error("Failed to switch branch");
      await fetchBranches();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to switch branch");
    } finally {
      setOperating(null);
    }
  };

  const handleDelete = async (name: string) => {
    if (!confirm(`Delete branch "${name}"? This cannot be undone.`)) return;
    setOperating(name);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/git/branches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, action: "delete" }),
      });
      if (!res.ok) throw new Error("Failed to delete branch");
      await fetchBranches();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete branch");
    } finally {
      setOperating(null);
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
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">Branches</h3>
        <button
          onClick={() => setShowCreate(!showCreate)}
          className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          title="Create branch"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      {showCreate && (
        <div className="flex gap-2">
          <input
            value={newBranchName}
            onChange={(e) => setNewBranchName(e.target.value)}
            placeholder="Branch name..."
            className="flex-1 rounded-md border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none focus:ring-2 focus:ring-ring"
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCreate();
            }}
          />
          <button
            onClick={handleCreate}
            disabled={!newBranchName.trim() || operating !== null}
            className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            Create
          </button>
        </div>
      )}

      <div className="space-y-1">
        {branches.map((branch) => (
          <div
            key={branch.name}
            className={cn(
              "group flex items-center gap-2 rounded-md px-3 py-2",
              branch.current && "bg-accent",
            )}
          >
            <GitBranch className={cn("h-4 w-4 shrink-0", branch.current ? "text-primary" : "text-muted-foreground")} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-xs font-medium text-foreground">
                  {branch.name}
                </span>
                {branch.current && (
                  <span className="rounded bg-primary/10 px-1.5 py-0.5 text-xs text-primary">
                    current
                  </span>
                )}
              </div>
              <p className="truncate text-xs text-muted-foreground">
                {branch.lastCommit}
              </p>
            </div>

            {!branch.current && (
              <div className="flex gap-1 opacity-0 group-hover:opacity-100">
                <button
                  onClick={() => handleSwitch(branch.name)}
                  disabled={operating !== null}
                  className="rounded p-1 text-muted-foreground hover:text-foreground"
                  title="Switch to this branch"
                >
                  {operating === branch.name ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <SwitchCamera className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  onClick={() => handleDelete(branch.name)}
                  disabled={operating !== null}
                  className="rounded p-1 text-muted-foreground hover:text-destructive"
                  title="Delete branch"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
