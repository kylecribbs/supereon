import { headers } from "next/headers";
import { MembersPanel } from "@/components/workspace/members-panel";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function MembersPage({ params }: PageProps) {
  const { id } = await params;
  const h = await headers();
  const currentUserId = h.get("x-user-id") ?? "";

  return (
    <div className="flex h-full flex-col">
      <div className="mb-4">
        <h1 className="text-xl font-semibold text-foreground">
          Workspace Members
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage who has access to this workspace and their roles.
        </p>
      </div>
      <div className="flex-1">
        <MembersPanel workspaceId={id} currentUserId={currentUserId} />
      </div>
    </div>
  );
}
