import { query, queryOne } from "@/lib/db";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Workspace, WorkspaceActivity } from "@/types";
import { WorkspaceDetail } from "@/components/workspace/workspace-detail";

interface PageProps {
  params: Promise<{ id: string }>;
}

async function getWorkspace(
  id: string,
  userId: string,
): Promise<Workspace | null> {
  try {
    const workspace = await queryOne<Workspace>(
      "SELECT * FROM forge_ui.workspaces WHERE id = $1",
      [id],
    );

    if (!workspace) return null;

    // Check access
    if (workspace.owner_id === userId) return workspace;

    const member = await queryOne<{ workspace_id: string }>(
      "SELECT workspace_id FROM forge_ui.workspace_members WHERE workspace_id = $1 AND user_id = $2",
      [id, userId],
    );

    return member ? workspace : null;
  } catch (err) {
    console.error("[workspace] Failed to fetch workspace:", err);
    throw new Error(
      "Unable to load workspace details. The database may be unavailable. Please try again later.",
    );
  }
}

async function getActivity(workspaceId: string): Promise<WorkspaceActivity[]> {
  try {
    return query<WorkspaceActivity>(
      `SELECT * FROM forge_ui.workspace_activity
       WHERE workspace_id = $1
       ORDER BY created_at DESC
       LIMIT 20`,
      [workspaceId],
    );
  } catch (err) {
    console.error("[workspace] Failed to fetch activity:", err);
    return []; // Gracefully degrade — activity is non-critical
  }
}

export default async function WorkspaceDetailPage({ params }: PageProps) {
  const h = await headers();
  const userId = h.get("x-user-id") ?? "";
  const { id } = await params;

  if (!userId) {
    notFound();
  }

  const workspace = await getWorkspace(id, userId);

  if (!workspace) {
    notFound();
  }

  const activity = await getActivity(id);

  return <WorkspaceDetail workspace={workspace} activity={activity} />;
}
