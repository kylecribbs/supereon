"use client";

import { useState, useEffect, useCallback } from "react";
import { cn } from "@/lib/utils";

interface PresenceUser {
  user_id: string;
  user_name: string;
  user_email: string;
  status: "active" | "idle" | "offline";
  current_page: string | null;
}

interface PresenceIndicatorProps {
  workspaceId: string;
  maxVisible?: number;
}

const statusColors: Record<string, string> = {
  active: "bg-green-400",
  idle: "bg-yellow-400",
  offline: "bg-muted-foreground",
};

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function PresenceIndicator({
  workspaceId,
  maxVisible = 4,
}: PresenceIndicatorProps) {
  const [users, setUsers] = useState<PresenceUser[]>([]);

  const fetchPresence = useCallback(async () => {
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/presence`);
      if (!res.ok) return;
      const json = await res.json();
      setUsers(json.data ?? []);
    } catch {
      // Presence is best-effort
    }
  }, [workspaceId]);

  useEffect(() => {
    fetchPresence();
    const interval = setInterval(fetchPresence, 10000);
    return () => clearInterval(interval);
  }, [fetchPresence]);

  // Update own presence
  useEffect(() => {
    const updatePresence = async () => {
      try {
        await fetch(`/api/workspaces/${workspaceId}/presence`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            current_page: window.location.pathname,
          }),
        });
      } catch {
        // Best-effort
      }
    };

    updatePresence();
    const interval = setInterval(updatePresence, 30000);

    // Mark as offline on page unload
    const handleUnload = () => {
      navigator.sendBeacon(`/api/workspaces/${workspaceId}/presence/leave`);
    };
    window.addEventListener("beforeunload", handleUnload);

    return () => {
      clearInterval(interval);
      window.removeEventListener("beforeunload", handleUnload);
    };
  }, [workspaceId]);

  if (users.length === 0) return null;

  const visibleUsers = users.slice(0, maxVisible);
  const overflowCount = users.length - maxVisible;

  return (
    <div className="flex items-center gap-1">
      <div className="flex -space-x-2">
        {visibleUsers.map((user) => (
          <div
            key={user.user_id}
            className="group relative"
            title={`${user.user_name} (${user.status})${user.current_page ? ` — ${user.current_page}` : ""}`}
          >
            <div
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full border-2 border-background text-xs font-medium text-white",
                user.status === "active" && "bg-green-500",
                user.status === "idle" && "bg-yellow-500",
                user.status === "offline" && "bg-muted-foreground",
              )}
            >
              {getInitials(user.user_name)}
            </div>
            <div className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-background">
              <div className={cn("h-full w-full rounded-full", statusColors[user.status] ?? statusColors.offline)} />
            </div>
          </div>
        ))}
      </div>
      {overflowCount > 0 && (
        <span className="ml-1 text-xs text-muted-foreground">
          +{overflowCount}
        </span>
      )}
    </div>
  );
}
