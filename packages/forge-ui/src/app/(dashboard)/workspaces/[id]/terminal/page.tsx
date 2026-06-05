import { TerminalClientWrapper } from "@/components/workspace/terminal-client-wrapper";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function TerminalPage({ params }: PageProps) {
  const { id } = await params;

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-hidden">
        <TerminalClientWrapper workspaceId={id} />
      </div>
    </div>
  );
}
