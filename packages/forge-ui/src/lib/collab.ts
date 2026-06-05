/**
 * Real-Time Collaboration via Yjs
 *
 * Provides Y.js document sync, WebSocket provider setup,
 * and Monaco editor bindings for multiplayer editing.
 */

import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";

// ── Types ──

export interface CollabUser {
  name: string;
  color: string;
  colorLight: string;
  clientId: number;
}

export interface CollabSession {
  doc: Y.Doc;
  provider: WebsocketProvider;
  destroy: () => void;
}

// ── User Colors ──

const USER_COLORS = [
  { color: "#e06c75", colorLight: "#e06c7533" },
  { color: "#61afef", colorLight: "#61afef33" },
  { color: "#98c379", colorLight: "#98c37933" },
  { color: "#c678dd", colorLight: "#c678dd33" },
  { color: "#e5c07b", colorLight: "#e5c07b33" },
  { color: "#56b6c2", colorLight: "#56b6c233" },
  { color: "#d19a66", colorLight: "#d19a6633" },
  { color: "#be5046", colorLight: "#be504633" },
];

// ── Collab Provider ──

/**
 * Create a Y.js collaboration session for a specific file in a workspace.
 * Connects to the collaboration WebSocket server.
 */
export function createCollabSession(
  workspaceId: string,
  filePath: string,
  userName: string,
  wsUrl?: string,
): CollabSession {
  const doc = new Y.Doc();

  const roomName = `ws-${workspaceId}-${filePath.replace(/[^a-zA-Z0-9-]/g, "_")}`;
  const serverUrl = wsUrl ?? process.env.NEXT_PUBLIC_COLLAB_WS_URL ?? `ws://${typeof window !== "undefined" ? window.location.host : "localhost:3001"}/collab`;

  const colorIndex = Math.abs(hashString(userName)) % USER_COLORS.length;
  const firstColor = USER_COLORS[0]!;
  const chosenColor = USER_COLORS[colorIndex];
  const color = chosenColor?.color ?? firstColor.color;
  const colorLight = chosenColor?.colorLight ?? firstColor.colorLight;

  const provider = new WebsocketProvider(
    serverUrl,
    roomName,
    doc,
    {
      connect: true,
      params: {},
    },
  );

  // Set user awareness info
  provider.awareness.setLocalStateField("user", {
    name: userName,
    color,
    colorLight,
    clientId: provider.awareness.clientID,
  });

  const destroy = () => {
    provider.destroy();
    doc.destroy();
  };

  return { doc, provider, destroy };
}

/**
 * Get the list of connected users from a collaboration session.
 */
export function getConnectedUsers(provider: WebsocketProvider): CollabUser[] {
  const users: CollabUser[] = [];

  provider.awareness.getStates().forEach((state) => {
    if (state.user) {
      users.push(state.user as CollabUser);
    }
  });

  return users;
}

// ── Helpers ──

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  return hash;
}
