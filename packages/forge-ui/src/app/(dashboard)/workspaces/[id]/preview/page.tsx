import { LivePreview } from "@/components/preview/live-preview";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function PreviewPage({ params }: PageProps) {
  const { id } = await params;

  return (
    <div className="flex h-full flex-col">
      <LivePreview workspaceId={id} />
    </div>
  );
}
