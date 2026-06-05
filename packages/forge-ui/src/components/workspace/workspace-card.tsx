import Link from "next/link";
import { cn, formatRelativeTime } from "@/lib/utils";
import type { Workspace } from "@/types";
import { FolderKanban, Clock, ChevronRight } from "lucide-react";

// ── Status badge styling ──

const statusStyles: Record<string, string> = {
  running: "bg-green-500/10 text-green-400 border-green-500/20",
  stopped: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20",
  error: "bg-red-500/10 text-red-400 border-red-500/20",
  creating: "bg-blue-500/10 text-blue-400 border-blue-500/20",
  deleted: "bg-muted text-muted-foreground border-border",
};

const statusLabels: Record<string, string> = {
  running: "Running",
  stopped: "Stopped",
  error: "Error",
  creating: "Creating",
  deleted: "Deleted",
};

// ── Props ──

interface WorkspaceCardProps {
  workspace: Workspace;
}

// ── Component ──

export function WorkspaceCard({ workspace }: WorkspaceCardProps) {
  return (
    <Link
      href={`/workspaces/${workspace.id}`}
      className={cn(
        "group block rounded-lg border border-border bg-card p-4 transition-all",
        "hover:border-ring/50 hover:shadow-md hover:bg-card/80",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary">
            <FolderKanban className="h-5 w-5 text-muted-foreground" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-foreground group-hover:text-primary">
              {workspace.name}
            </h3>
            {workspace.description && (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {workspace.description}
              </p>
            )}
          </div>
        </div>
        <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {/* Status badge */}
        <span
          className={cn(
            "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium",
            statusStyles[workspace.status] ?? statusStyles.error,
          )}
        >
          {statusLabels[workspace.status] ?? workspace.status}
        </span>

        {/* Template badge */}
        {workspace.template && (
          <span className="inline-flex items-center rounded-full border border-border bg-secondary/50 px-2 py-0.5 text-xs font-medium text-muted-foreground">
            {workspace.template}
          </span>
        )}

        {/* Relative time */}
        <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground">
          <Clock className="h-3 w-3" />
          {formatRelativeTime(workspace.updated_at)}
        </span>
      </div>
    </Link>
  );
}
