"use client";

import * as React from "react";
import Link from "next/link";
import { Users, Plus, Search, Shield, UserCircle, Trash2, Loader2 } from "lucide-react";
import { cn, formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

// ── Types ──

interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: "admin" | "user";
  created_at: string;
  updated_at: string;
  workspace_count: string;
}

interface InviteUserForm {
  email: string;
  name: string;
  password: string;
  role: "admin" | "user";
}

const defaultInviteForm: InviteUserForm = {
  email: "",
  name: "",
  password: "",
  role: "user",
};

// ── Confirm Delete Dialog ──

function ConfirmDeleteDialog({
  open,
  onOpenChange,
  onConfirm,
  userName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  userName: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete User</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete <strong>{userName}</strong>? This
            action cannot be undone and will remove all associated data.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="mt-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
          >
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Invite User Dialog ──

function InviteUserDialog({
  open,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: InviteUserForm) => void;
}) {
  const [form, setForm] = React.useState<InviteUserForm>(defaultInviteForm);

  React.useEffect(() => {
    if (!open) {
      setForm(defaultInviteForm);
    }
  }, [open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(form);
    onOpenChange(false);
  };

  const isValid =
    form.email.trim() &&
    form.name.trim() &&
    form.password.length >= 8;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="min-w-[480px]">
        <DialogHeader>
          <DialogTitle>Invite User</DialogTitle>
          <DialogDescription>
            Create a new user account. The user will receive their credentials
            to log in.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">Name</label>
            <Input
              placeholder="John Doe"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Email</label>
            <Input
              type="email"
              placeholder="john@example.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Password</label>
            <Input
              type="password"
              placeholder="Min. 8 characters"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              required
              minLength={8}
            />
            {form.password.length > 0 && form.password.length < 8 && (
              <p className="text-xs text-destructive">
                Password must be at least 8 characters
              </p>
            )}
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Role</label>
            <select
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              value={form.role}
              onChange={(e) =>
                setForm({
                  ...form,
                  role: e.target.value as "admin" | "user",
                })
              }
            >
              <option value="user">User</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!isValid}>
              Create User
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── Edit Role Dialog ──

function EditRoleDialog({
  open,
  onOpenChange,
  onSave,
  currentRole,
  userName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (newRole: "admin" | "user") => void;
  currentRole: "admin" | "user";
  userName: string;
}) {
  const [selectedRole, setSelectedRole] = React.useState<"admin" | "user">(currentRole);

  React.useEffect(() => {
    if (open) {
      setSelectedRole(currentRole);
    }
  }, [open, currentRole]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change Role</DialogTitle>
          <DialogDescription>
            Update role for <strong>{userName}</strong>.
          </DialogDescription>
        </DialogHeader>
        <div className="py-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">Role</label>
            <select
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              value={selectedRole}
              onChange={(e) =>
                setSelectedRole(e.target.value as "admin" | "user")
              }
            >
              <option value="user">User</option>
              <option value="admin">Admin</option>
            </select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              onSave(selectedRole);
              onOpenChange(false);
            }}
            disabled={selectedRole === currentRole}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Main Page ──

export default function AdminUsersPage() {
  // ── Data State ──
  const [users, setUsers] = React.useState<AdminUser[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // ── Search ──
  const [searchQuery, setSearchQuery] = React.useState("");

  // ── Dialogs ──
  const [inviteDialogOpen, setInviteDialogOpen] = React.useState(false);
  const [editRoleDialogOpen, setEditRoleDialogOpen] = React.useState(false);
  const [editRoleTarget, setEditRoleTarget] = React.useState<{
    id: string;
    name: string;
    role: "admin" | "user";
  } | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<{
    id: string;
    name: string;
  } | null>(null);

  // ── Feedback ──
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    message: string;
    id: number;
  } | null>(null);

  const showFeedback = (type: "success" | "error", message: string) => {
    setFeedback({ type, message, id: Date.now() });
  };

  // ── Fetch Users ──
  const fetchUsers = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/users");
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to fetch users");
      }
      const data = await res.json();
      setUsers(data.data ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "An unexpected error occurred",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // ── Filter by search ──
  const filteredUsers = React.useMemo(() => {
    if (!searchQuery.trim()) return users;
    const q = searchQuery.toLowerCase();
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q),
    );
  }, [users, searchQuery]);

  // ── Create User ──
  const handleInviteUser = async (data: InviteUserForm) => {
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to create user");
      }
      const result = await res.json();
      setUsers((prev) => [result.data, ...prev]);
      showFeedback("success", `User "${data.name}" created successfully`);
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to create user",
      );
    }
  };

  // ── Update Role ──
  const handleUpdateRole = async (newRole: "admin" | "user") => {
    if (!editRoleTarget) return;
    try {
      const res = await fetch(`/api/admin/users/${editRoleTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: newRole }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to update role");
      }
      const result = await res.json();
      setUsers((prev) =>
        prev.map((u) => (u.id === editRoleTarget.id ? result.data : u)),
      );
      showFeedback("success", `Role updated for "${editRoleTarget.name}"`);
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to update role",
      );
    }
  };

  // ── Delete User ──
  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    try {
      const res = await fetch(`/api/admin/users/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to delete user");
      }
      setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
      showFeedback("success", `User "${deleteTarget.name}" deleted`);
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to delete user",
      );
    }
  };

  // ── Loading State ──
  if (loading) {
    return (
      <div className="space-y-8">
        <div>
          <Link
            href="/admin"
            className="text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            &larr; Back to Admin
          </Link>
          <h1 className="text-3xl font-bold tracking-tight mt-2">
            User Management
          </h1>
          <p className="text-muted-foreground mt-1">
            Manage user accounts, roles, and permissions
          </p>
        </div>
        <div className="flex items-center justify-center py-20">
          <div className="flex flex-col items-center gap-2 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
            <span className="text-sm">Loading users...</span>
          </div>
        </div>
      </div>
    );
  }

  // ── Error State ──
  if (error) {
    return (
      <div className="space-y-8">
        <div>
          <Link
            href="/admin"
            className="text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            &larr; Back to Admin
          </Link>
          <h1 className="text-3xl font-bold tracking-tight mt-2">
            User Management
          </h1>
          <p className="text-muted-foreground mt-1">
            Manage user accounts, roles, and permissions
          </p>
        </div>
        <Card className="border-red-500/30 bg-red-500/5">
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-red-600">{error}</p>
            <Button variant="outline" onClick={fetchUsers}>
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ── Render ──
  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div>
        <Link
          href="/admin"
          className="text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          &larr; Back to Admin
        </Link>
        <h1 className="text-3xl font-bold tracking-tight mt-2">
          User Management
        </h1>
        <p className="text-muted-foreground mt-1">
          Manage user accounts, roles, and permissions
        </p>
      </div>

      {/* Feedback Toast */}
      {feedback && (
        <div
          className={cn(
            "fixed right-6 top-20 z-50 flex items-center gap-3 rounded-lg border px-4 py-3 shadow-lg",
            feedback.type === "success"
              ? "border-green-500/30 bg-green-500/10 text-green-600"
              : "border-red-500/30 bg-red-500/10 text-red-600",
          )}
        >
          <span className="text-sm font-medium">{feedback.message}</span>
          <button
            onClick={() => setFeedback(null)}
            className="ml-2 text-current opacity-60 hover:opacity-100"
          >
            &times;
          </button>
        </div>
      )}

      {/* Search & Actions Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by name or email..."
            className="pl-9"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <Button onClick={() => setInviteDialogOpen(true)}>
          <Plus className="mr-1 h-4 w-4" />
          Invite User
        </Button>
      </div>

      {/* Users Table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base font-medium">
              <span className="flex items-center gap-2">
                <Users className="h-4 w-4" />
                {filteredUsers.length} user{filteredUsers.length !== 1 ? "s" : ""}
              </span>
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {filteredUsers.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <UserCircle className="h-12 w-12 text-muted-foreground" />
              <h3 className="mt-4 text-lg font-semibold">
                {searchQuery ? "No users match your search" : "No users found"}
              </h3>
              <p className="mt-2 text-sm text-muted-foreground max-w-md">
                {searchQuery
                  ? "Try a different search term."
                  : "Users will appear here once they register or are invited."}
              </p>
              {!searchQuery && (
                <Button
                  className="mt-6"
                  onClick={() => setInviteDialogOpen(true)}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Invite your first user
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="px-6 py-3 text-left font-medium text-muted-foreground">
                      Name
                    </th>
                    <th className="px-6 py-3 text-left font-medium text-muted-foreground">
                      Email
                    </th>
                    <th className="px-6 py-3 text-left font-medium text-muted-foreground">
                      Role
                    </th>
                    <th className="px-6 py-3 text-center font-medium text-muted-foreground">
                      Workspaces
                    </th>
                    <th className="px-6 py-3 text-left font-medium text-muted-foreground">
                      Created
                    </th>
                    <th className="px-6 py-3 text-right font-medium text-muted-foreground">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((user) => (
                    <tr
                      key={user.id}
                      className="border-b border-border last:border-0 hover:bg-muted/50 transition-colors"
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <UserCircle className="h-5 w-5 text-muted-foreground shrink-0" />
                          <span className="font-medium truncate max-w-[200px]">
                            {user.name}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-muted-foreground">
                        <span className="truncate max-w-[240px] block">
                          {user.email}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <Badge
                          variant={
                            user.role === "admin" ? "destructive" : "secondary"
                          }
                          className="capitalize"
                        >
                          {user.role === "admin" ? (
                            <Shield className="mr-1 h-3 w-3" />
                          ) : (
                            <UserCircle className="mr-1 h-3 w-3" />
                          )}
                          {user.role}
                        </Badge>
                      </td>
                      <td className="px-6 py-4 text-center">
                        <Badge variant="outline" className="font-mono">
                          {user.workspace_count}
                        </Badge>
                      </td>
                      <td className="px-6 py-4 text-muted-foreground text-xs whitespace-nowrap">
                        {formatDate(user.created_at)}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditRoleTarget({
                                id: user.id,
                                name: user.name,
                                role: user.role,
                              });
                              setEditRoleDialogOpen(true);
                            }}
                          >
                            <Shield className="h-3.5 w-3.5 mr-1" />
                            Role
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:text-destructive"
                            onClick={() => {
                              setDeleteTarget({
                                id: user.id,
                                name: user.name,
                              });
                              setDeleteDialogOpen(true);
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Invite User Dialog */}
      <InviteUserDialog
        open={inviteDialogOpen}
        onOpenChange={setInviteDialogOpen}
        onSubmit={handleInviteUser}
      />

      {/* Edit Role Dialog */}
      {editRoleTarget && (
        <EditRoleDialog
          open={editRoleDialogOpen}
          onOpenChange={setEditRoleDialogOpen}
          onSave={handleUpdateRole}
          currentRole={editRoleTarget.role}
          userName={editRoleTarget.name}
        />
      )}

      {/* Delete Confirmation Dialog */}
      {deleteTarget && (
        <ConfirmDeleteDialog
          open={deleteDialogOpen}
          onOpenChange={setDeleteDialogOpen}
          onConfirm={handleDeleteUser}
          userName={deleteTarget.name}
        />
      )}
    </div>
  );
}
