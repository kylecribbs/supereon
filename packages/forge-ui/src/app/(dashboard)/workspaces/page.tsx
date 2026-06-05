import Link from "next/link";
import { query } from "@/lib/db";
import { headers } from "next/headers";
import type { Workspace } from "@/types";
import { WorkspaceCard } from "@/components/workspace/workspace-card";
import { Plus } from "lucide-react";

async function getWorkspaces(): Promise<Workspace[]> {
  const h = await headers();
  const userId = h.get("x-user-id") ?? "";

  if (!userId) return [];

  return query<Workspace>(
    `SELECT w.* FROM forge_ui.workspaces w
     LEFT JOIN forge_ui.workspace_members wm ON w.id = wm.workspace_id
     WHERE w.owner_id = $1 OR wm.user_id = $1
     GROUP BY w.id ORDER BY w.updated_at DESC`,
    [userId],
  );
}

export default async function WorkspacesPage() {
  const workspaces = await getWorkspaces();

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Workspaces</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage your development workspaces
          </p>
        </div>
        <Link
          href="/workspaces/new"
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <Plus className="h-4 w-4" />
          Create Workspace
        </Link>
      </div>

      {/* Workspace grid or empty state */}
      {workspaces.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-card px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-secondary">
            <svg
              className="h-6 w-6 text-muted-foreground"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M2.25 12.75V12A2.25 2.25 0 014.5 9.75h15A2.25 2.25 0 0121.75 12v.75m-8.69-6.44l-2.12-2.12a1.5 1.5 0 00-1.061-.44H4.5A2.25 2.25 0 002.25 6v12a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9a2.25 2.25 0 00-2.25-2.25h-5.379a1.5 1.5 0 01-1.06-.44z"
              />
            </svg>
          </div>
          <h2 className="mt-4 text-lg font-semibold text-foreground">
            No workspaces yet
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Create your first workspace to get started with AI-powered development.
          </p>
          <Link
            href="/workspaces/new"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            Create Workspace
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {workspaces.map((ws) => (
            <WorkspaceCard key={ws.id} workspace={ws} />
          ))}
        </div>
      )}
    </div>
  );
}
