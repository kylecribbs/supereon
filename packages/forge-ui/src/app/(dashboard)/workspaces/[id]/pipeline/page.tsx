import { PipelineView } from "@/components/pipeline/pipeline-view";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function PipelinePage({ params }: PageProps) {
  const { id } = await params;

  return (
    <div className="flex h-full flex-col">
      <div className="mb-4">
        <h1 className="text-xl font-semibold text-foreground">
          Pipeline
        </h1>
        <p className="text-sm text-muted-foreground">
          View and manage the development pipeline for this workspace.
        </p>
      </div>
      <div className="flex-1">
        <PipelineView workspaceId={id} />
      </div>
    </div>
  );
}
