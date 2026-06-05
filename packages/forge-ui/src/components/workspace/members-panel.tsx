"use client";

import * as React from "react";
import { cn, formatDate } from "@/lib/utils";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Users,
  UserPlus,
  Shield,
  Crown,
  Edit3,
  Trash2,
  Loader2,
} from "lucide-react";

// ── Types ──

interface Member {
  workspace_id: string;
  user_id: string;
  role: "owner" | "editor" | "viewer";
  invited_at: string;
  accepted_at: string | null;
  email: string;
  name: string;
  platform_role: string;
}

interface MembersPanelProps {
  workspaceId: string;
  currentUserId: string;
}

// ── Role helpers ──

const roleStyles: Record<string, string> = {
  owner: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20",
  editor: "bg-blue-500/10 text-blue-400 border-blue-500/20",
  viewer: "bg-gray-500/10 text-gray-400 border-gray-500/20",
};

const roleLabels: Record<string, string> = {
  owner: "Owner",
  editor: "Editor",
  viewer: "Viewer",
};

const roleIcons: Record<string, React.FC<{ className?: string }>> = {
  owner: Crown,
  editor: Edit3,
  viewer: Shield,
};

// ── Component ──

export function MembersPanel({ workspaceId, currentUserId }: MembersPanelProps) {
  const [members, setMembers] = React.useState<Member[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [isOwner, setIsOwner] = React.useState(false);

  // Invite dialog state
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [inviteRole, setInviteRole] = React.useState<"editor" | "viewer">("editor");
  const [inviting, setInviting] = React.useState(false);
  const [inviteError, setInviteError] = React.useState<string | null>(null);

  // Remove confirm dialog state
  const [removeTarget, setRemoveTarget] = React.useState<Member | null>(null);
  const [removing, setRemoving] = React.useState(false);

  // Role change state
  const [changingRole, setChangingRole] = React.useState<string | null>(null);

  // ── Fetch members ──
  const fetchMembers = React.useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/workspaces/${workspaceId}/members`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to fetch members");
      }
      const json = await res.json();
      const data = json.data as Member[];

      setMembers(data);
      const ownerId = data.find((m) => m.role === "owner")?.user_id ?? "";
      setIsOwner(currentUserId === ownerId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load members");
    } finally {
      setLoading(false);
    }
  }, [workspaceId, currentUserId]);

  React.useEffect(() => {
    fetchMembers();
  }, [fetchMembers]);

  // ── Invite member ──
  const handleInvite = async () => {
    if (!inviteEmail.trim()) return;
    setInviting(true);
    setInviteError(null);

    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to invite member");
      }

      setInviteOpen(false);
      setInviteEmail("");
      setInviteRole("editor");
      await fetchMembers();
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : "Failed to invite");
    } finally {
      setInviting(false);
    }
  };

  // ── Remove member ──
  const handleRemove = async () => {
    if (!removeTarget) return;
    setRemoving(true);

    try {
      const res = await fetch(
        `/api/workspaces/${workspaceId}/members/${removeTarget.user_id}`,
        { method: "DELETE" },
      );

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to remove member");
      }

      setRemoveTarget(null);
      await fetchMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove member");
    } finally {
      setRemoving(false);
    }
  };

  // ── Change role ──
  const handleRoleChange = async (member: Member, newRole: "editor" | "viewer" | "owner") => {
    if (newRole === member.role) return;
    setChangingRole(member.user_id);

    try {
      const res = await fetch(
        `/api/workspaces/${workspaceId}/members/${member.user_id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: newRole }),
        },
      );

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to change role");
      }

      await fetchMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to change role");
    } finally {
      setChangingRole(null);
    }
  };

  // ── Render ──

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="py-8 text-center">
          <p className="text-sm text-destructive">{error}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={fetchMembers}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header with invite button */}
      {isOwner && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            {members.length} {members.length === 1 ? "member" : "members"}
          </p>
          <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
            <Button
              variant="default"
              size="sm"
              onClick={() => setInviteOpen(true)}
            >
              <UserPlus className="mr-1.5 h-4 w-4" />
              Invite Member
            </Button>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Invite Member</DialogTitle>
                <DialogDescription>
                  Invite someone to collaborate on this workspace. They must have
                  a registered account.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">
                    Email address
                  </label>
                  <Input
                    type="email"
                    placeholder="colleague@example.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">
                    Role
                  </label>
                  <select
                    value={inviteRole}
                    onChange={(e) =>
                      setInviteRole(e.target.value as "editor" | "viewer")
                    }
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <option value="editor">Editor — Can read and write</option>
                    <option value="viewer">Viewer — Read-only access</option>
                  </select>
                </div>

                {inviteError && (
                  <p className="text-sm text-destructive">{inviteError}</p>
                )}
              </div>

              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setInviteOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleInvite}
                  disabled={inviting || !inviteEmail.trim()}
                >
                  {inviting && (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  )}
                  Send Invite
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      )}

      {/* Members list */}
      {members.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Users className="h-8 w-8 text-muted-foreground" />
            <h3 className="mt-3 text-sm font-medium text-foreground">
              No members yet
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Invite someone to collaborate.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {members.map((member) => {
            const RoleIcon = roleIcons[member.role];
            const isCurrentUser = currentUserId === member.user_id;

            return (
              <Card key={member.user_id}>
                <CardContent className="flex items-center gap-4 p-4">
                  {/* Avatar */}
                  <Avatar className="h-10 w-10 shrink-0">
                    <AvatarFallback>
                      {member.name.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>

                  {/* Info */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-foreground">
                        {member.name}
                      </span>
                      {isCurrentUser && (
                        <span className="text-xs text-muted-foreground">
                          (you)
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {member.email}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Joined {formatDate(member.invited_at)}
                    </p>
                  </div>

                  {/* Role badge */}
                  <Badge
                    className={cn(
                      "shrink-0 gap-1 border",
                      roleStyles[member.role] ?? roleStyles.viewer,
                    )}
                    variant="outline"
                  >
                    {RoleIcon && <RoleIcon className="h-3 w-3" />}
                    {roleLabels[member.role] ?? member.role}
                  </Badge>

                  {/* Actions (owner only) */}
                  {isOwner && member.role !== "owner" && (
                    <div className="flex items-center gap-1 shrink-0">
                      {/* Role change dropdown */}
                      <select
                        value={member.role}
                        onChange={(e) =>
                          handleRoleChange(
                            member,
                            e.target.value as "editor" | "viewer",
                          )
                        }
                        disabled={changingRole === member.user_id}
                        className="h-8 rounded-md border border-input bg-transparent px-2 text-xs text-foreground transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
                      >
                        <option value="editor">Editor</option>
                        <option value="viewer">Viewer</option>
                      </select>

                      {changingRole === member.user_id ? (
                        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                      ) : (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => setRemoveTarget(member)}
                        >
                          <Trash2 className="h-4 w-4" />
                          <span className="sr-only">Remove member</span>
                        </Button>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Remove confirmation dialog */}
      <Dialog
        open={!!removeTarget}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove Member</DialogTitle>
            <DialogDescription>
              Are you sure you want to remove{" "}
              <strong>{removeTarget?.name}</strong> from this workspace? They
              will lose access immediately.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setRemoveTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleRemove}
              disabled={removing}
            >
              {removing && (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              )}
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
