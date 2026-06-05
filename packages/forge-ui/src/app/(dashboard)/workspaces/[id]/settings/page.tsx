"use client";

import * as React from "react";
import { use } from "react";
import Link from "next/link";
import { Loader2, Check, Server, ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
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
import type {
  ClusterRegistry,
  WorkspaceDeployTarget,
  DeployEnvironment,
  ClusterHealthStatus,
} from "@/types";

// ── Configuration ──

const ENVIRONMENTS: {
  key: DeployEnvironment;
  label: string;
  badgeVariant: "default" | "secondary" | "destructive" | "outline";
}[] = [
  { key: "dev", label: "Development", badgeVariant: "default" },
  { key: "staging", label: "Staging", badgeVariant: "secondary" },
  { key: "production", label: "Production", badgeVariant: "destructive" },
];

const HEALTH_STATUS_CONFIG: Record<
  ClusterHealthStatus,
  { dotColor: string; label: string; textColor: string }
> = {
  healthy: { dotColor: "bg-green-400", label: "Healthy", textColor: "text-green-400" },
  degraded: { dotColor: "bg-yellow-400", label: "Degraded", textColor: "text-yellow-400" },
  unhealthy: { dotColor: "bg-red-400", label: "Unhealthy", textColor: "text-red-400" },
  unknown: { dotColor: "bg-gray-400", label: "Unknown", textColor: "text-gray-400" },
};

// ── Health Status Dot ──

function HealthDot({ status }: { status: ClusterHealthStatus }) {
  const cfg = HEALTH_STATUS_CONFIG[status];
  return (
    <span
      className={cn("inline-block h-2 w-2 rounded-full shrink-0", cfg.dotColor)}
      title={cfg.label}
    />
  );
}

// ── Environment Badge ──

function EnvBadge({
  env,
}: {
  env: (typeof ENVIRONMENTS)[number];
}) {
  return (
    <Badge variant={env.badgeVariant} className="shrink-0 capitalize">
      {env.label}
    </Badge>
  );
}

// ── Main Page ──

export default function WorkspaceSettingsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: workspaceId } = use(params);

  // ── Data State ──
  const [workspace, setWorkspace] = React.useState<{
    name: string;
    slug: string;
  } | null>(null);
  const [clusters, setClusters] = React.useState<ClusterRegistry[]>([]);
  const [deployTargets, setDeployTargets] = React.useState<
    WorkspaceDeployTarget[]
  >([]);
  const [loading, setLoading] = React.useState(true);

  // ── Form State ──
  const [selections, setSelections] = React.useState<
    Record<DeployEnvironment, { clusterId: string; namespace: string }>
  >({
    dev: { clusterId: "", namespace: "" },
    staging: { clusterId: "", namespace: "" },
    production: { clusterId: "", namespace: "" },
  });
  const [saving, setSaving] = React.useState<DeployEnvironment | null>(null);

  // ── Feedback ──
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // ── Derived helpers ──
  const getCurrentTarget = React.useCallback(
    (env: DeployEnvironment) =>
      deployTargets.find((t) => t.environment === env) ?? null,
    [deployTargets],
  );

  const getSelectedCluster = React.useCallback(
    (env: DeployEnvironment) => {
      const id = selections[env].clusterId;
      if (!id) return null;
      return clusters.find((c) => c.id === id) ?? null;
    },
    [selections, clusters],
  );

  // ── Fetch Data ──
  const fetchData = React.useCallback(async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const [workspaceRes, clustersRes, targetsRes] = await Promise.all([
        fetch(`/api/workspaces/${workspaceId}`),
        fetch("/api/admin/clusters"),
        fetch(`/api/workspaces/${workspaceId}/deploy-targets`),
      ]);

      let slug = "";
      if (workspaceRes.ok) {
        const wData = await workspaceRes.json();
        const w = wData.data ?? null;
        if (w) {
          setWorkspace({ name: w.name, slug: w.slug });
          slug = w.slug;
        }
      }

      let allClusters: ClusterRegistry[] = [];
      if (clustersRes.ok) {
        const cData = await clustersRes.json();
        allClusters = cData.data ?? [];
        setClusters(allClusters);
      }

      let targets: WorkspaceDeployTarget[] = [];
      if (targetsRes.ok) {
        const tData = await targetsRes.json();
        targets = tData.data ?? [];
        setDeployTargets(targets);
      }

      // Build initial selections from existing targets
      const namespaceDefaults: Record<DeployEnvironment, string> = {
        dev: slug ? `forge-${slug}-dev` : "",
        staging: slug ? `forge-${slug}-staging` : "",
        production: slug ? `forge-${slug}-production` : "",
      };

      setSelections({
        dev: { clusterId: "", namespace: namespaceDefaults.dev },
        staging: { clusterId: "", namespace: namespaceDefaults.staging },
        production: { clusterId: "", namespace: namespaceDefaults.production },
      });

      // Overwrite with any existing targets
      setSelections((prev) => {
        const updated = { ...prev };
        for (const target of targets) {
          updated[target.environment] = {
            clusterId: target.cluster_id,
            namespace: target.namespace ?? prev[target.environment].namespace,
          };
        }
        return updated;
      });
    } catch (err) {
      console.error("[settings] Failed to load data:", err);
      setFeedback({
        type: "error",
        message: "Failed to load workspace settings. Please try again.",
      });
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  React.useEffect(() => {
    fetchData();
  }, [fetchData]);

  // ── Save Handler ──
  const handleSave = async (env: DeployEnvironment) => {
    const selection = selections[env];
    if (!selection.clusterId) return;

    setSaving(env);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/workspaces/${workspaceId}/deploy-targets`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cluster_id: selection.clusterId,
            environment: env,
            namespace: selection.namespace.trim() || undefined,
          }),
        },
      );

      if (!res.ok) {
        const err = await res.json();
        throw new Error(
          err.error?.message ?? "Failed to save deploy target",
        );
      }

      setFeedback({
        type: "success",
        message: `${env.charAt(0).toUpperCase() + env.slice(1)} deploy target saved`,
      });

      // Refresh targets
      const targetsRes = await fetch(
        `/api/workspaces/${workspaceId}/deploy-targets`,
      );
      if (targetsRes.ok) {
        const tData = await targetsRes.json();
        setDeployTargets(tData.data ?? []);
      }
    } catch (err) {
      setFeedback({
        type: "error",
        message:
          err instanceof Error ? err.message : "Failed to save deploy target",
      });
    } finally {
      setSaving(null);
    }
  };

  // ── Loading State ──
  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <Link
            href={`/workspaces/${workspaceId}`}
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to workspace
          </Link>
          <h1 className="text-xl font-semibold text-foreground">
            Workspace Settings
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Configure deployment targets and workspace preferences.
          </p>
        </div>
        <div className="flex items-center justify-center py-20">
          <div className="flex flex-col items-center gap-2 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span className="text-sm">Loading settings...</span>
          </div>
        </div>
      </div>
    );
  }

  // ── Error State (no workspace) ──
  if (!loading && !workspace) {
    return (
      <div className="space-y-6">
        <div>
          <Link
            href="/workspaces"
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to workspaces
          </Link>
          <h1 className="text-xl font-semibold text-foreground">
            Workspace not found
          </h1>
        </div>
        <Card className="border-red-500/30 bg-red-500/5">
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-red-600">
              This workspace could not be loaded or you do not have access.
            </p>
            <Button variant="outline" onClick={fetchData}>
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const activeTargets = deployTargets.filter((t) =>
    clusters.some((c) => c.id === t.cluster_id),
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <Link
          href={`/workspaces/${workspaceId}`}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors mb-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to workspace
        </Link>
        <h1 className="text-xl font-semibold text-foreground">
          Workspace Settings
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Configure deployment targets and workspace preferences.
        </p>
      </div>

      {/* Feedback */}
      {feedback && (
        <div
          className={cn(
            "flex items-center gap-2 rounded-lg border px-4 py-3 text-sm",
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
            &times;
          </button>
        </div>
      )}

      {/* ── Deploy Targets Section ── */}
      <Card>
        <CardHeader>
          <CardTitle>Deploy Targets</CardTitle>
          <CardDescription>
            Select which Kubernetes cluster each environment should deploy to
            and configure the target namespace.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {ENVIRONMENTS.map((env) => {
            const currentTarget = getCurrentTarget(env.key);
            const selectedCluster = getSelectedCluster(env.key);
            const isSaving = saving === env.key;
            const hasSelection = !!selections[env.key].clusterId;
            const isUnchanged =
              currentTarget?.cluster_id === selections[env.key].clusterId &&
              (currentTarget?.namespace ?? "") ===
                selections[env.key].namespace.trim();

            return (
              <div
                key={env.key}
                className="rounded-lg border border-border p-4 space-y-3"
              >
                {/* Row 1: Environment label + current status */}
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <EnvBadge env={env} />
                    {currentTarget && selectedCluster && (
                      <span className="text-xs text-muted-foreground flex items-center gap-1.5">
                        <Check className="h-3 w-3 text-green-400" />
                        Currently using{" "}
                        <strong className="text-foreground">
                          {selectedCluster.name}
                        </strong>
                        {currentTarget.namespace && (
                          <>
                            <span className="text-muted-foreground/50">/</span>
                            <span className="font-mono">
                              {currentTarget.namespace}
                            </span>
                          </>
                        )}
                      </span>
                    )}
                    {!currentTarget && (
                      <span className="text-xs text-muted-foreground">
                        Not configured
                      </span>
                    )}
                  </div>
                </div>

                {/* Row 2: Cluster dropdown */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">
                      Cluster
                    </label>
                    <select
                      className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                      value={selections[env.key].clusterId}
                      onChange={(e) =>
                        setSelections((prev) => ({
                          ...prev,
                          [env.key]: {
                            ...prev[env.key],
                            clusterId: e.target.value,
                          },
                        }))
                      }
                    >
                      <option value="">— Select a cluster —</option>
                      {clusters
                        .filter((c) => c.is_active)
                        .map((cluster) => {
                          const healthCfg =
                            HEALTH_STATUS_CONFIG[cluster.health_status];
                          return (
                            <option key={cluster.id} value={cluster.id}>
                              {cluster.name}{" "}
                              {cluster.endpoint
                                ? `(${cluster.endpoint.length > 40 ? cluster.endpoint.slice(0, 40) + "..." : cluster.endpoint})`
                                : ""}{" "}
                              [{healthCfg.label}]
                              {cluster.region ? ` @${cluster.region}` : ""}
                            </option>
                          );
                        })}
                    </select>
                  </div>

                  {/* Namespace */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">
                      Namespace
                    </label>
                    <Input
                      placeholder="forge-&lt;slug&gt;-&lt;env&gt;"
                      value={selections[env.key].namespace}
                      onChange={(e) =>
                        setSelections((prev) => ({
                          ...prev,
                          [env.key]: {
                            ...prev[env.key],
                            namespace: e.target.value,
                          },
                        }))
                      }
                    />
                  </div>
                </div>

                {/* Row 3: Cluster detail + Save */}
                <div className="flex items-center justify-between flex-wrap gap-2">
                  {selectedCluster ? (
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <div className="flex items-center gap-1.5">
                        <HealthDot status={selectedCluster.health_status} />
                        <span
                          className={
                            HEALTH_STATUS_CONFIG[
                              selectedCluster.health_status
                            ].textColor
                          }
                        >
                          {
                            HEALTH_STATUS_CONFIG[
                              selectedCluster.health_status
                            ].label
                          }
                        </span>
                      </div>
                      <span className="font-mono truncate max-w-[200px]">
                        {selectedCluster.endpoint.length > 35
                          ? selectedCluster.endpoint.slice(0, 35) + "..."
                          : selectedCluster.endpoint}
                      </span>
                      {selectedCluster.region && (
                        <Badge variant="outline" className="text-xs">
                          {selectedCluster.region}
                        </Badge>
                      )}
                    </div>
                  ) : (
                    <div />
                  )}
                  <Button
                    size="sm"
                    onClick={() => handleSave(env.key)}
                    disabled={!hasSelection || isSaving || isUnchanged}
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                        Saving...
                      </>
                    ) : (
                      "Save"
                    )}
                  </Button>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* ── Active Deploy Targets Summary ── */}
      <Card>
        <CardHeader>
          <CardTitle>Active Deploy Targets</CardTitle>
          <CardDescription>
            Summary of currently configured deploy targets across all
            environments.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {activeTargets.length === 0 ? (
            <div className="flex flex-col items-center py-8 text-center text-muted-foreground">
              <Server className="h-8 w-8 mb-2" />
              <p className="text-sm">No deploy targets configured yet.</p>
              <p className="text-xs mt-1">
                Set up at least one environment above to see it here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">
                      Environment
                    </th>
                    <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">
                      Cluster
                    </th>
                    <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">
                      Namespace
                    </th>
                    <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">
                      Health Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {activeTargets.map((target) => {
                    const cluster = clusters.find(
                      (c) => c.id === target.cluster_id,
                    );
                    const envConfig = ENVIRONMENTS.find(
                      (e) => e.key === target.environment,
                    );
                    const healthCfg = cluster
                      ? HEALTH_STATUS_CONFIG[cluster.health_status]
                      : HEALTH_STATUS_CONFIG.unknown;

                    return (
                      <tr
                        key={target.id}
                        className="border-b border-border last:border-0 hover:bg-muted/50 transition-colors"
                      >
                        <td className="px-4 py-3">
                          {envConfig && (
                            <Badge
                              variant={envConfig.badgeVariant}
                              className="capitalize"
                            >
                              {envConfig.label}
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {cluster ? (
                            <div className="flex items-center gap-2">
                              <span className="font-medium">
                                {cluster.name}
                              </span>
                              <span className="text-xs text-muted-foreground font-mono truncate max-w-[160px] hidden sm:inline">
                                {cluster.endpoint.length > 30
                                  ? cluster.endpoint.slice(0, 30) + "..."
                                  : cluster.endpoint}
                              </span>
                            </div>
                          ) : (
                            <span className="text-muted-foreground italic">
                              Unknown cluster
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {target.namespace ? (
                            <span className="font-mono text-xs">
                              {target.namespace}
                            </span>
                          ) : (
                            <span className="text-muted-foreground italic">
                              —
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {cluster ? (
                            <div className="flex items-center gap-1.5">
                              <HealthDot status={cluster.health_status} />
                              <span
                                className={cn("text-xs", healthCfg.textColor)}
                              >
                                {healthCfg.label}
                              </span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <HealthDot status="unknown" />
                              <span className="text-xs text-gray-400">
                                Unknown
                              </span>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
