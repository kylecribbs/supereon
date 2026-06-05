import { CommitDialog } from "@/components/git/commit-dialog";
import { VersionTimeline } from "@/components/git/version-timeline";
import { BranchManager } from "@/components/git/branch-manager";
import { GitStatusIndicator } from "@/components/git/git-status";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function GitPage({ params }: PageProps) {
  const { id } = await params;

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Git</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Version control for your workspace
          </p>
        </div>
        <CommitDialog workspaceId={id} />
      </div>

      {/* Status bar */}
      <GitStatusIndicator workspaceId={id} />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Version timeline */}
        <div>
          <VersionTimeline workspaceId={id} />
        </div>

        {/* Branch manager */}
        <div className="rounded-lg border border-border bg-card p-4">
          <BranchManager workspaceId={id} />
        </div>
      </div>
    </div>
  );
}
