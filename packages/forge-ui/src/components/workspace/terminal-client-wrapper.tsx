"use client";

import dynamic from "next/dynamic";

// xterm.js uses browser-only globals (`self`) — must skip SSR entirely.
// next/dynamic with ssr: false is only allowed in Client Components.
const TerminalEmbed = dynamic(
  () =>
    import("@/components/workspace/terminal-embed").then((m) => ({
      default: m.TerminalEmbed,
    })),
  { ssr: false },
);

interface TerminalClientWrapperProps {
  workspaceId: string;
}

export function TerminalClientWrapper({
  workspaceId,
}: TerminalClientWrapperProps) {
  return <TerminalEmbed workspaceId={workspaceId} />;
}
