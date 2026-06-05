import { queryOne } from "@/lib/db";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Workspace } from "@/types";
import { BoardPageClient } from "@/components/scrum/board-page-client";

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
    console.error("[board] Failed to fetch workspace:", err);
    throw new Error(
      "Unable to load workspace details. The database may be unavailable. Please try again later.",
    );
  }
}

export default async function BoardPage({ params }: PageProps) {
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

  return <BoardPageClient workspaceId={id} />;
}
