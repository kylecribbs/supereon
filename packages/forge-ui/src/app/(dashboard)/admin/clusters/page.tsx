"use client";

import * as React from "react";
import Link from "next/link";
import {
  Server,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  Loader2,
  Users,
  X,
  PlusCircle,
  MinusCircle,
  Activity,
} from "lucide-react";
import { cn, formatRelativeTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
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

type ClusterAuthType =
  | "kubeconfig"
  | "service_account_token"
  | "username_password"
  | "oidc"
  | "aws_iam"
  | "gcp_service_account";

type ClusterHealthStatus =
  | "healthy"
  | "degraded"
  | "unhealthy"
  | "unknown";

interface ClusterRegistry {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  endpoint: string;
  credentials_encrypted: string | null;
  auth_type: ClusterAuthType;
  region: string | null;
  tags: Record<string, string>;
  capabilities: Record<string, unknown>;
  is_active: boolean;
  health_status: ClusterHealthStatus;
  health_last_checked: string | null;
  health_message: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

type PrincipalType = "user" | "group" | "workspace";
type AccessPermission = "admin" | "use" | "view";

interface AccessEntry {
  id: string;
  cluster_id: string;
  principal_type: PrincipalType;
  principal_id: string;
  permission: AccessPermission;
  created_at: string;
}

interface ClusterFormData {
  name: string;
  description: string;
  endpoint: string;
  auth_type: ClusterAuthType;
  credentials: string;
  region: string;
  tags: { key: string; value: string }[];
  capabilities: string;
  is_active: boolean;
}

const defaultClusterForm: ClusterFormData = {
  name: "",
  description: "",
  endpoint: "",
  auth_type: "kubeconfig",
  credentials: "",
  region: "",
  tags: [],
  capabilities: "{}",
  is_active: true,
};

const AUTH_TYPE_LABELS: Record<ClusterAuthType, string> = {
  kubeconfig: "Kubeconfig",
  service_account_token: "Service Account Token",
  username_password: "Username / Password",
  oidc: "OIDC",
  aws_iam: "AWS IAM",
  gcp_service_account: "GCP Service Account",
};

const HEALTH_STATUS_CONFIG: Record<
  ClusterHealthStatus,
  { color: string; label: string }
> = {
  healthy: { color: "bg-green-400", label: "Healthy" },
  degraded: { color: "bg-yellow-400", label: "Degraded" },
  unhealthy: { color: "bg-red-400", label: "Unhealthy" },
  unknown: { color: "bg-gray-400", label: "Unknown" },
};

// ── Health Status Dot ──

function HealthDot({ status }: { status: ClusterHealthStatus }) {
  const cfg = HEALTH_STATUS_CONFIG[status];
  return (
    <span
      className={cn("inline-block h-2.5 w-2.5 rounded-full shrink-0", cfg.color)}
      title={cfg.label}
    />
  );
}

// ── Confirm Delete Dialog ──

function ConfirmDeleteDialog({
  open,
  onOpenChange,
  onConfirm,
  clusterName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  clusterName: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete Cluster</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete <strong>{clusterName}</strong>? This
            action cannot be undone and will remove all associated deploy targets
            and access controls.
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

// ── Cluster Form Dialog (Add / Edit) ──

function ClusterFormDialog({
  open,
  onOpenChange,
  onSubmit,
  cluster,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: ClusterFormData) => void;
  cluster?: ClusterRegistry | null;
}) {
  const [form, setForm] = React.useState<ClusterFormData>(defaultClusterForm);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      if (cluster) {
        const tagsArray = cluster.tags
          ? Object.entries(cluster.tags).map(([key, value]) => ({ key, value }))
          : [];
        setForm({
          name: cluster.name,
          description: cluster.description ?? "",
          endpoint: cluster.endpoint,
          auth_type: cluster.auth_type,
          credentials: "",
          region: cluster.region ?? "",
          tags: tagsArray.length > 0 ? tagsArray : [{ key: "", value: "" }],
          capabilities: JSON.stringify(cluster.capabilities, null, 2),
          is_active: cluster.is_active,
        });
      } else {
        setForm(defaultClusterForm);
      }
    }
  }, [open, cluster]);

  const addTagRow = () => {
    setForm((prev) => ({
      ...prev,
      tags: [...prev.tags, { key: "", value: "" }],
    }));
  };

  const removeTagRow = (index: number) => {
    setForm((prev) => ({
      ...prev,
      tags: prev.tags.filter((_, i) => i !== index),
    }));
  };

  const updateTag = (
    index: number,
    field: "key" | "value",
    val: string,
  ) => {
    setForm((prev) => {
      const tags = [...prev.tags];
      const current = tags[index] ?? { key: "", value: "" };
      tags[index] = { key: current.key, value: current.value, [field]: val };
      return { ...prev, tags };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      onSubmit(form);
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  const isValid = form.name.trim() && form.endpoint.trim();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="min-w-[560px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {cluster ? "Edit Cluster" : "Add Cluster"}
          </DialogTitle>
          <DialogDescription>
            {cluster
              ? "Update the Kubernetes cluster configuration."
              : "Register a new Kubernetes cluster for deployment."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Name & Endpoint */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">
                Name <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="production-cluster"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">
                Endpoint URL <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="https://api.k8s.example.com"
                value={form.endpoint}
                onChange={(e) => setForm({ ...form, endpoint: e.target.value })}
                required
              />
            </div>
          </div>

          {/* Description */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Description</label>
            <Input
              placeholder="Optional description of this cluster"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>

          {/* Auth Type & Region */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Auth Type</label>
              <select
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                value={form.auth_type}
                onChange={(e) =>
                  setForm({
                    ...form,
                    auth_type: e.target.value as ClusterAuthType,
                  })
                }
              >
                {(
                  Object.entries(
                    AUTH_TYPE_LABELS,
                  ) as [ClusterAuthType, string][]
                ).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Region</label>
              <Input
                placeholder="us-east-1"
                value={form.region}
                onChange={(e) => setForm({ ...form, region: e.target.value })}
              />
            </div>
          </div>

          {/* Credentials */}
          <div className="space-y-2">
            <label className="text-sm font-medium">
              Credentials
              {cluster && (
                <span className="ml-2 text-xs text-muted-foreground">
                  (leave blank to keep existing)
                </span>
              )}
            </label>
            <textarea
              className="flex min-h-[80px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring font-mono"
              placeholder={
                cluster
                  ? "•••••••••••••••• (masked)"
                  : "Paste kubeconfig YAML or token..."
              }
              value={form.credentials}
              onChange={(e) =>
                setForm({ ...form, credentials: e.target.value })
              }
            />
          </div>

          {/* Tags */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium">Tags</label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={addTagRow}
              >
                <PlusCircle className="h-3.5 w-3.5 mr-1" />
                Add Tag
              </Button>
            </div>
            {form.tags.map((tag, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <Input
                  placeholder="Key"
                  value={tag.key}
                  onChange={(e) => updateTag(idx, "key", e.target.value)}
                  className="flex-1"
                />
                <Input
                  placeholder="Value"
                  value={tag.value}
                  onChange={(e) => updateTag(idx, "value", e.target.value)}
                  className="flex-1"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-destructive shrink-0"
                  onClick={() => removeTagRow(idx)}
                  disabled={form.tags.length <= 1}
                >
                  <MinusCircle className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>

          {/* Capabilities */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Capabilities (JSON)</label>
            <textarea
              className="flex min-h-[80px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring font-mono"
              placeholder='{"workload_types": ["deployment", "statefulset"], "max_nodes": 100}'
              value={form.capabilities}
              onChange={(e) =>
                setForm({ ...form, capabilities: e.target.value })
              }
            />
          </div>

          {/* Active Toggle */}
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="is_active"
              className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
              checked={form.is_active}
              onChange={(e) =>
                setForm({ ...form, is_active: e.target.checked })
              }
            />
            <label htmlFor="is_active" className="text-sm font-medium">
              Active
            </label>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!isValid || submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {cluster ? "Save Changes" : "Add Cluster"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── Access Control Dialog ──

function AccessControlDialog({
  open,
  onOpenChange,
  clusterId,
  clusterName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clusterId: string;
  clusterName: string;
}) {
  const [accessList, setAccessList] = React.useState<AccessEntry[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [adding, setAdding] = React.useState(false);
  const [principalType, setPrincipalType] = React.useState<PrincipalType>("user");
  const [principalId, setPrincipalId] = React.useState("");
  const [permission, setPermission] = React.useState<AccessPermission>("use");
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const fetchAccess = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/clusters/${clusterId}/access`);
      if (!res.ok) throw new Error("Failed to fetch access list");
      const data = await res.json();
      setAccessList(data.data ?? []);
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to fetch access",
      });
    } finally {
      setLoading(false);
    }
  }, [clusterId]);

  React.useEffect(() => {
    if (open) fetchAccess();
  }, [open, fetchAccess]);

  const handleAddAccess = async () => {
    if (!principalId.trim()) return;
    setAdding(true);
    try {
      const res = await fetch(`/api/admin/clusters/${clusterId}/access`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          principal_type: principalType,
          principal_id: principalId.trim(),
          permission,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to add access");
      }
      const result = await res.json();
      setAccessList((prev) => [...prev, result.data]);
      setPrincipalId("");
      setFeedback({ type: "success", message: "Access added" });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to add access",
      });
    } finally {
      setAdding(false);
    }
  };

  const handleRevokeAccess = async (entryId: string) => {
    try {
      const res = await fetch(
        `/api/admin/clusters/${clusterId}/access/${entryId}`,
        { method: "DELETE" },
      );
      if (!res.ok) throw new Error("Failed to revoke access");
      setAccessList((prev) => prev.filter((e) => e.id !== entryId));
      setFeedback({ type: "success", message: "Access revoked" });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to revoke access",
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="min-w-[600px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Access Control</DialogTitle>
          <DialogDescription>
            Manage access for <strong>{clusterName}</strong>
          </DialogDescription>
        </DialogHeader>

        {/* Feedback */}
        {feedback && (
          <div
            className={cn(
              "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm",
              feedback.type === "success"
                ? "border-green-500/30 bg-green-500/10 text-green-600"
                : "border-red-500/30 bg-red-500/10 text-red-600",
            )}
          >
            <span className="flex-1">{feedback.message}</span>
            <button
              onClick={() => setFeedback(null)}
              className="text-current opacity-60 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Add Access Form */}
        <div className="flex items-end gap-2">
          <div className="space-y-1 flex-1">
            <label className="text-xs font-medium text-muted-foreground">
              Principal Type
            </label>
            <select
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              value={principalType}
              onChange={(e) =>
                setPrincipalType(e.target.value as PrincipalType)
              }
            >
              <option value="user">User</option>
              <option value="group">Group</option>
              <option value="workspace">Workspace</option>
            </select>
          </div>
          <div className="space-y-1 flex-[2]">
            <label className="text-xs font-medium text-muted-foreground">
              Principal ID
            </label>
            <Input
              placeholder="Enter user ID, group name, or workspace slug"
              value={principalId}
              onChange={(e) => setPrincipalId(e.target.value)}
            />
          </div>
          <div className="space-y-1 flex-1">
            <label className="text-xs font-medium text-muted-foreground">
              Permission
            </label>
            <select
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              value={permission}
              onChange={(e) =>
                setPermission(e.target.value as AccessPermission)
              }
            >
              <option value="admin">Admin</option>
              <option value="use">Use</option>
              <option value="view">View</option>
            </select>
          </div>
          <Button
            size="sm"
            onClick={handleAddAccess}
            disabled={!principalId.trim() || adding}
          >
            {adding ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            Add
          </Button>
        </div>

        {/* Access List */}
        <div className="mt-4">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : accessList.length === 0 ? (
            <div className="flex flex-col items-center py-8 text-center text-muted-foreground">
              <Users className="h-8 w-8 mb-2" />
              <p className="text-sm">No access entries yet</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">
                      Type
                    </th>
                    <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">
                      Principal
                    </th>
                    <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">
                      Permission
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium text-muted-foreground">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {accessList.map((entry) => (
                    <tr
                      key={entry.id}
                      className="border-b border-border last:border-0 hover:bg-muted/50 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <Badge variant="outline" className="capitalize">
                          {entry.principal_type}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {entry.principal_id}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            entry.permission === "admin"
                              ? "destructive"
                              : entry.permission === "use"
                                ? "default"
                                : "secondary"
                          }
                          className="capitalize"
                        >
                          {entry.permission}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive hover:text-destructive"
                          onClick={() => handleRevokeAccess(entry.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Main Page ──

export default function AdminClustersPage() {
  // ── Data State ──
  const [clusters, setClusters] = React.useState<ClusterRegistry[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // ── Dialogs ──
  const [formDialogOpen, setFormDialogOpen] = React.useState(false);
  const [editingCluster, setEditingCluster] =
    React.useState<ClusterRegistry | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<{
    id: string;
    name: string;
  } | null>(null);
  const [accessDialogOpen, setAccessDialogOpen] = React.useState(false);
  const [accessTarget, setAccessTarget] = React.useState<{
    id: string;
    name: string;
  } | null>(null);

  // ── Health Check Loading ──
  const [healthLoading, setHealthLoading] = React.useState<Set<string>>(
    new Set(),
  );

  // ── Feedback ──
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    message: string;
    id: number;
  } | null>(null);

  const showFeedback = (type: "success" | "error", message: string) => {
    setFeedback({ type, message, id: Date.now() });
  };

  // ── Fetch Clusters ──
  const fetchClusters = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/clusters");
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to fetch clusters");
      }
      const data = await res.json();
      setClusters(data.data ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "An unexpected error occurred",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    fetchClusters();
  }, [fetchClusters]);

  // ── Stats ──
  const stats = React.useMemo(() => {
    const total = clusters.length;
    const healthy = clusters.filter((c) => c.health_status === "healthy").length;
    const degraded = clusters.filter(
      (c) => c.health_status === "degraded",
    ).length;
    const inactive = clusters.filter((c) => !c.is_active).length;
    return { total, healthy, degraded, inactive };
  }, [clusters]);

  // ── Create / Update Cluster ──
  const handleSaveCluster = async (data: ClusterFormData) => {
    try {
      const tagsObj: Record<string, string> = {};
      data.tags.forEach((t) => {
        if (t.key.trim()) tagsObj[t.key.trim()] = t.value.trim();
      });

      let capabilities: Record<string, unknown> = {};
      try {
        capabilities = JSON.parse(data.capabilities || "{}");
      } catch {
        showFeedback("error", "Invalid capabilities JSON");
        return;
      }

      const body = {
        name: data.name.trim(),
        description: data.description.trim() || undefined,
        endpoint: data.endpoint.trim(),
        auth_type: data.auth_type,
        credentials: data.credentials || undefined,
        region: data.region.trim() || undefined,
        tags: Object.keys(tagsObj).length > 0 ? tagsObj : undefined,
        capabilities,
        is_active: data.is_active,
      };

      if (editingCluster) {
        const res = await fetch(`/api/admin/clusters/${editingCluster.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error?.message ?? "Failed to update cluster");
        }
        const result = await res.json();
        setClusters((prev) =>
          prev.map((c) => (c.id === editingCluster.id ? result.data : c)),
        );
        showFeedback("success", `Cluster "${data.name}" updated`);
      } else {
        const res = await fetch("/api/admin/clusters", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error?.message ?? "Failed to create cluster");
        }
        const result = await res.json();
        setClusters((prev) => [result.data, ...prev]);
        showFeedback("success", `Cluster "${data.name}" created`);
      }
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Operation failed",
      );
    }
  };

  // ── Delete Cluster ──
  const handleDeleteCluster = async () => {
    if (!deleteTarget) return;
    try {
      const res = await fetch(`/api/admin/clusters/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to delete cluster");
      }
      setClusters((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      showFeedback("success", `Cluster "${deleteTarget.name}" deleted`);
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to delete cluster",
      );
    }
  };

  // ── Health Check ──
  const handleHealthCheck = async (clusterId: string) => {
    setHealthLoading((prev) => new Set(prev).add(clusterId));
    try {
      const res = await fetch(`/api/admin/clusters/${clusterId}/health`, {
        method: "POST",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Health check failed");
      }
      const result = await res.json();
      setClusters((prev) =>
        prev.map((c) => (c.id === clusterId ? { ...c, ...result.data } : c)),
      );
      showFeedback("success", "Health check completed");
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Health check failed",
      );
    } finally {
      setHealthLoading((prev) => {
        const next = new Set(prev);
        next.delete(clusterId);
        return next;
      });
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
            Infrastructure — Kubernetes Clusters
          </h1>
          <p className="text-muted-foreground mt-1">
            Manage Kubernetes cluster registrations, health, and access control
          </p>
        </div>
        <div className="flex items-center justify-center py-20">
          <div className="flex flex-col items-center gap-2 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
            <span className="text-sm">Loading clusters...</span>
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
            Infrastructure — Kubernetes Clusters
          </h1>
          <p className="text-muted-foreground mt-1">
            Manage Kubernetes cluster registrations, health, and access control
          </p>
        </div>
        <Card className="border-red-500/30 bg-red-500/5">
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-red-600">{error}</p>
            <Button variant="outline" onClick={fetchClusters}>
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
          Infrastructure — Kubernetes Clusters
        </h1>
        <p className="text-muted-foreground mt-1">
          Manage Kubernetes cluster registrations, health, and access control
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

      {/* Stats Row */}
      <div className="grid gap-4 grid-cols-2 sm:grid-cols-4">
        <Card>
          <CardContent className="flex items-center gap-3 py-4">
            <Server className="h-5 w-5 text-muted-foreground shrink-0" />
            <div>
              <p className="text-2xl font-bold">{stats.total}</p>
              <p className="text-xs text-muted-foreground">Total Clusters</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 py-4">
            <span className="h-3 w-3 rounded-full bg-green-400 shrink-0" />
            <div>
              <p className="text-2xl font-bold text-green-400">
                {stats.healthy}
              </p>
              <p className="text-xs text-muted-foreground">Healthy</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 py-4">
            <span className="h-3 w-3 rounded-full bg-yellow-400 shrink-0" />
            <div>
              <p className="text-2xl font-bold text-yellow-400">
                {stats.degraded}
              </p>
              <p className="text-xs text-muted-foreground">Degraded</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 py-4">
            <span className="h-3 w-3 rounded-full bg-gray-400 shrink-0" />
            <div>
              <p className="text-2xl font-bold text-gray-400">
                {stats.inactive}
              </p>
              <p className="text-xs text-muted-foreground">Inactive</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Actions Bar */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {clusters.length} cluster{clusters.length !== 1 ? "s" : ""} registered
        </p>
        <Button
          onClick={() => {
            setEditingCluster(null);
            setFormDialogOpen(true);
          }}
        >
          <Plus className="mr-1 h-4 w-4" />
          Add Cluster
        </Button>
      </div>

      {/* Clusters Grid */}
      {clusters.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <Server className="h-12 w-12 text-muted-foreground" />
            <h3 className="mt-4 text-lg font-semibold">No clusters registered</h3>
            <p className="mt-2 text-sm text-muted-foreground max-w-md">
              Register your first Kubernetes cluster to enable workspace
              deployments across dev, test, and production environments.
            </p>
            <Button
              className="mt-6"
              onClick={() => {
                setEditingCluster(null);
                setFormDialogOpen(true);
              }}
            >
              <Plus className="mr-2 h-4 w-4" />
              Add your first cluster
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {clusters.map((cluster) => {
            const healthCfg = HEALTH_STATUS_CONFIG[cluster.health_status];
            return (
              <Card key={cluster.id} className="flex flex-col">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <Activity className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                      <CardTitle className="text-sm font-semibold truncate">
                        {cluster.name}
                      </CardTitle>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <HealthDot status={cluster.health_status} />
                      <span className="text-xs text-muted-foreground">
                        {healthCfg.label}
                      </span>
                    </div>
                  </div>
                  <CardDescription className="mt-1">
                    <span className="block truncate text-xs font-mono">
                      {cluster.endpoint.length > 45
                        ? cluster.endpoint.slice(0, 45) + "..."
                        : cluster.endpoint}
                    </span>
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex-1 flex flex-col gap-3 pb-4">
                  {/* Region & Auth Type */}
                  <div className="flex flex-wrap items-center gap-2">
                    {cluster.region && (
                      <Badge variant="outline" className="text-xs">
                        {cluster.region}
                      </Badge>
                    )}
                    <Badge variant="secondary" className="text-xs">
                      {AUTH_TYPE_LABELS[cluster.auth_type]}
                    </Badge>
                    {!cluster.is_active && (
                      <Badge variant="destructive" className="text-xs">
                        Inactive
                      </Badge>
                    )}
                  </div>

                  {/* Tags */}
                  {Object.keys(cluster.tags ?? {}).length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {Object.entries(cluster.tags).map(([key, value]) => (
                        <span
                          key={key}
                          className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary"
                        >
                          {key}: {value}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Last Health Check */}
                  <p className="mt-auto text-xs text-muted-foreground pt-2">
                    {cluster.health_last_checked
                      ? `Last checked ${formatRelativeTime(cluster.health_last_checked)}`
                      : "Health not checked yet"}
                  </p>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-border">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditingCluster(cluster);
                        setFormDialogOpen(true);
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleHealthCheck(cluster.id)}
                      disabled={healthLoading.has(cluster.id)}
                    >
                      {healthLoading.has(cluster.id) ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5 mr-1" />
                      )}
                      Health
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setAccessTarget({
                          id: cluster.id,
                          name: cluster.name,
                        });
                        setAccessDialogOpen(true);
                      }}
                    >
                      <Shield className="h-3.5 w-3.5 mr-1" />
                      Access
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive ml-auto"
                      onClick={() => {
                        setDeleteTarget({
                          id: cluster.id,
                          name: cluster.name,
                        });
                        setDeleteDialogOpen(true);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Cluster Form Dialog (Add / Edit) */}
      <ClusterFormDialog
        open={formDialogOpen}
        onOpenChange={(open) => {
          setFormDialogOpen(open);
          if (!open) setEditingCluster(null);
        }}
        onSubmit={handleSaveCluster}
        cluster={editingCluster}
      />

      {/* Access Control Dialog */}
      {accessTarget && (
        <AccessControlDialog
          open={accessDialogOpen}
          onOpenChange={(open) => {
            setAccessDialogOpen(open);
            if (!open) setAccessTarget(null);
          }}
          clusterId={accessTarget.id}
          clusterName={accessTarget.name}
        />
      )}

      {/* Delete Confirmation Dialog */}
      {deleteTarget && (
        <ConfirmDeleteDialog
          open={deleteDialogOpen}
          onOpenChange={(open) => {
            setDeleteDialogOpen(open);
            if (!open) setDeleteTarget(null);
          }}
          onConfirm={handleDeleteCluster}
          clusterName={deleteTarget.name}
        />
      )}
    </div>
  );
}
