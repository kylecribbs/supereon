import { ChatPanel } from "@/components/chat/chat-panel";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function ChatPage({ params }: PageProps) {
  const { id } = await params;

  return (
    <div className="h-full -m-6 overflow-hidden">
      <ChatPanel workspaceId={id} />
    </div>
  );
}
