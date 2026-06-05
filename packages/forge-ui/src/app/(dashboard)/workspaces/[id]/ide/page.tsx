import { MonacoIDE } from "@/components/workspace/monaco-ide";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function IDEPage({ params }: PageProps) {
  const { id } = await params;

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-hidden">
        <MonacoIDE workspaceId={id} />
      </div>
    </div>
  );
}
