"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Loader2,
  AlertTriangle,
  RefreshCw,
  ChevronLeft,
  FileText,
  Activity,
} from "lucide-react";
import type {
  WorkspaceDeployTarget,
  NamespacePod,
  NamespaceDeployment,
  NamespaceService,
  NamespacePVC,
  NamespaceEvent,
  NamespaceStats,
} from "@/types";

// ── Types ──

interface NamespaceData {
  pods: NamespacePod[];
  deployments: NamespaceDeployment[];
  services: NamespaceService[];
  pvcs: NamespacePVC[];
  events: NamespaceEvent[];
  stats: NamespaceStats;
}

// ── Status badge helpers ──

const podStatusVariant = (
  status: string,
): "default" | "secondary" | "destructive" | "outline" => {
  const s = status.toLowerCase();
  if (s === "running") return "default";
  if (s === "pending") return "secondary";
  if (s === "failed" || s === "error" || s === "crashloopbackoff") return "destructive";
  return "outline";
};

const eventTypeVariant = (
  type: string,
): "default" | "secondary" | "destructive" | "outline" => {
  return type === "Normal" ? "default" : "destructive";
};

// ── Time formatting ──

function formatAge(age: string): string {
  return age;
}

// ── Stat Card ──

function StatCard({
  label,
  value,
  sub,
}: {
  label: string;
  value: number | string;
  sub?: string;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="mt-1 text-2xl font-bold text-foreground">{value}</p>
        {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
      </CardContent>
    </Card>
  );
}

// ── Pod Logs Modal ──

function PodLogsModal({
  workspaceId,
  clusterId,
  namespace,
  podName,
  open,
  onOpenChange,
}: {
  workspaceId: string;
  clusterId: string;
  namespace: string;
  podName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [logs, setLogs] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        cluster_id: clusterId,
        namespace,
        pod: podName,
        tail: "200",
      });
      const res = await fetch(
        `/api/workspaces/${workspaceId}/namespace/logs?${params}`,
      );
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Failed to fetch pod logs");
      }
      const json: { data: string[] } = await res.json();
      setLogs(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setLoading(false);
    }
  }, [workspaceId, clusterId, namespace, podName]);

  useEffect(() => {
    if (open) fetchLogs();
  }, [open, fetchLogs]);

  useEffect(() => {
    if (!autoRefresh || !open) return;
    const interval = setInterval(fetchLogs, 5000);
    return () => clearInterval(interval);
  }, [autoRefresh, open, fetchLogs]);

  // Auto-scroll to bottom on new logs
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Logs: {podName}</DialogTitle>
          <DialogDescription>
            Recent log output from pod <strong>{podName}</strong> in namespace{" "}
            <strong>{namespace}</strong>.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchLogs}
            disabled={loading}
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", loading && "animate-spin")}
            />
            Refresh
          </Button>
          <Button
            variant={autoRefresh ? "default" : "outline"}
            size="sm"
            onClick={() => setAutoRefresh(!autoRefresh)}
          >
            <Activity className="h-3.5 w-3.5" />
            Auto-refresh
          </Button>
        </div>
        <div
          ref={scrollRef}
          className="mt-2 max-h-[60vh] overflow-auto rounded-lg bg-black p-4 font-mono text-xs leading-relaxed text-green-400"
        >
          {loading && logs.length === 0 ? (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" />
              Loading logs…
            </div>
          ) : error ? (
            <div className="flex items-center gap-2 text-red-400">
              <AlertTriangle className="h-3 w-3" />
              {error}
            </div>
          ) : logs.length === 0 ? (
            <span className="text-muted-foreground">No log output available.</span>
          ) : (
            logs.map((line, i) => (
              <div key={i} className="whitespace-pre-wrap break-all">
                {line}
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── Table Helpers ──

function PodsTable({
  pods,
  onViewLogs,
}: {
  pods: NamespacePod[];
  onViewLogs: (pod: string) => void;
}) {
  if (pods.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No pods found in this namespace.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border">
            <th className="pb-3 text-left font-medium text-muted-foreground">Name</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Status</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Restarts</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">CPU</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Memory</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Age</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Actions</th>
          </tr>
        </thead>
        <tbody>
          {pods.map((pod) => (
            <tr key={pod.name} className="border-b border-border/50 hover:bg-muted/30">
              <td className="py-2.5 pr-4 font-medium text-foreground">{pod.name}</td>
              <td className="py-2.5 pr-4">
                <Badge variant={podStatusVariant(pod.status)} className="capitalize">
                  {pod.status}
                </Badge>
              </td>
              <td className="py-2.5 pr-4 text-foreground">{pod.restarts}</td>
              <td className="py-2.5 pr-4 text-muted-foreground">{pod.cpu ?? "—"}</td>
              <td className="py-2.5 pr-4 text-muted-foreground">{pod.memory ?? "—"}</td>
              <td className="py-2.5 pr-4 text-muted-foreground">{formatAge(pod.age)}</td>
              <td className="py-2.5">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onViewLogs(pod.name)}
                >
                  <FileText className="h-3.5 w-3.5" />
                  View Logs
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DeploymentsTable({
  deployments,
}: {
  deployments: NamespaceDeployment[];
}) {
  if (deployments.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No deployments found in this namespace.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border">
            <th className="pb-3 text-left font-medium text-muted-foreground">Name</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Replicas</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Available</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Age</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Images</th>
          </tr>
        </thead>
        <tbody>
          {deployments.map((dep) => (
            <tr key={dep.name} className="border-b border-border/50 hover:bg-muted/30">
              <td className="py-2.5 pr-4 font-medium text-foreground">{dep.name}</td>
              <td className="py-2.5 pr-4 text-foreground">
                {dep.ready}/{dep.replicas}
              </td>
              <td className="py-2.5 pr-4 text-foreground">{dep.available}</td>
              <td className="py-2.5 pr-4 text-muted-foreground">
                {formatAge(dep.age)}
              </td>
              <td className="py-2.5">
                <div className="flex flex-wrap gap-1">
                  {dep.images.map((img, i) => (
                    <Badge key={i} variant="outline" className="max-w-[200px] truncate text-xs">
                      {img}
                    </Badge>
                  ))}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ServicesTable({ services }: { services: NamespaceService[] }) {
  if (services.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No services found in this namespace.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border">
            <th className="pb-3 text-left font-medium text-muted-foreground">Name</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Type</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Cluster IP</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Ports</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Age</th>
          </tr>
        </thead>
        <tbody>
          {services.map((svc) => (
            <tr key={svc.name} className="border-b border-border/50 hover:bg-muted/30">
              <td className="py-2.5 pr-4 font-medium text-foreground">{svc.name}</td>
              <td className="py-2.5 pr-4 text-foreground">{svc.type}</td>
              <td className="py-2.5 pr-4 font-mono text-xs text-muted-foreground">
                {svc.clusterIP}
              </td>
              <td className="py-2.5 pr-4 text-foreground">
                {svc.ports.join(", ")}
              </td>
              <td className="py-2.5 text-muted-foreground">
                {formatAge(svc.age)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PVCsTable({ pvcs }: { pvcs: NamespacePVC[] }) {
  if (pvcs.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No persistent volume claims found in this namespace.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border">
            <th className="pb-3 text-left font-medium text-muted-foreground">Name</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Status</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Capacity</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Storage Class</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Age</th>
          </tr>
        </thead>
        <tbody>
          {pvcs.map((pvc) => (
            <tr key={pvc.name} className="border-b border-border/50 hover:bg-muted/30">
              <td className="py-2.5 pr-4 font-medium text-foreground">{pvc.name}</td>
              <td className="py-2.5 pr-4">
                <Badge variant={podStatusVariant(pvc.status)} className="capitalize">
                  {pvc.status}
                </Badge>
              </td>
              <td className="py-2.5 pr-4 text-foreground">{pvc.capacity}</td>
              <td className="py-2.5 pr-4 text-muted-foreground">
                {pvc.storageClass}
              </td>
              <td className="py-2.5 text-muted-foreground">
                {formatAge(pvc.age)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EventsTable({ events }: { events: NamespaceEvent[] }) {
  if (events.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No events found in this namespace.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border">
            <th className="pb-3 text-left font-medium text-muted-foreground">Type</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Reason</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Message</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Count</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Last Seen</th>
            <th className="pb-3 text-left font-medium text-muted-foreground">Object</th>
          </tr>
        </thead>
        <tbody>
          {events.map((evt, i) => (
            <tr key={`${evt.object}-${evt.reason}-${i}`} className="border-b border-border/50 hover:bg-muted/30">
              <td className="py-2.5 pr-4">
                <Badge variant={eventTypeVariant(evt.type)} className="capitalize">
                  {evt.type}
                </Badge>
              </td>
              <td className="py-2.5 pr-4 font-medium text-foreground">
                {evt.reason}
              </td>
              <td className="max-w-xs py-2.5 pr-4 truncate text-muted-foreground">
                {evt.message}
              </td>
              <td className="py-2.5 pr-4 text-foreground">{evt.count}</td>
              <td className="py-2.5 pr-4 text-muted-foreground">
                {evt.lastSeen}
              </td>
              <td className="py-2.5 font-mono text-xs text-muted-foreground">
                {evt.object}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Main Component ──

export default function NamespaceDashboardPage({
  params: paramsPromise,
}: {
  params: Promise<{ id: string }>;
}) {
  const [params, setParams] = useState<{ id: string } | null>(null);

  // Resolve the async params
  useEffect(() => {
    paramsPromise.then(setParams);
  }, [paramsPromise]);

  if (!params) {
    return (
      <div className="flex items-center justify-center p-12">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return <NamespaceDashboardInner workspaceId={params.id} />;
}

function NamespaceDashboardInner({
  workspaceId,
}: {
  workspaceId: string;
}) {
  const [deployTargets, setDeployTargets] = useState<WorkspaceDeployTarget[]>([]);
  const [selectedTarget, setSelectedTarget] = useState<WorkspaceDeployTarget | null>(null);
  const [namespaceData, setNamespaceData] = useState<NamespaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logsModal, setLogsModal] = useState<{
    open: boolean;
    pod: string;
    clusterId: string;
    namespace: string;
  }>({ open: false, pod: "", clusterId: "", namespace: "" });

  // ── Fetch deploy targets ──

  const fetchDeployTargets = useCallback(async () => {
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/deploy-targets`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Failed to fetch deploy targets");
      }
      const json: { data: WorkspaceDeployTarget[] } = await res.json();
      setDeployTargets(json.data);
      // Auto-select first target if none selected
      if (json.data.length > 0 && !selectedTarget) {
        setSelectedTarget(json.data[0]!);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch deploy targets");
    } finally {
      setLoading(false);
    }
  }, [workspaceId, selectedTarget]);

  useEffect(() => {
    fetchDeployTargets();
  }, [fetchDeployTargets]);

  // ── Fetch namespace data ──

  const fetchNamespaceData = useCallback(async () => {
    if (!selectedTarget) return;
    const namespace = selectedTarget.namespace;
    if (!namespace) return;

    setDataLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        cluster_id: selectedTarget.cluster_id,
        namespace,
      });
      const res = await fetch(
        `/api/workspaces/${workspaceId}/namespace?${params}`,
      );
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Failed to fetch namespace data");
      }
      const json: { data: NamespaceData } = await res.json();
      setNamespaceData(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setDataLoading(false);
    }
  }, [workspaceId, selectedTarget]);

  // Fetch data on mount and when selected target changes
  useEffect(() => {
    fetchNamespaceData();
  }, [fetchNamespaceData]);

  // Auto-refresh every 30 seconds
  useEffect(() => {
    if (!selectedTarget) return;
    const interval = setInterval(fetchNamespaceData, 30000);
    return () => clearInterval(interval);
  }, [fetchNamespaceData, selectedTarget]);

  // ── Handlers ──

  const handleEnvironmentChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const target = deployTargets.find((dt) => dt.id === e.target.value);
    if (target) setSelectedTarget(target);
  };

  const handleViewLogs = (pod: string) => {
    if (!selectedTarget) return;
    setLogsModal({
      open: true,
      pod,
      clusterId: selectedTarget.cluster_id,
      namespace: selectedTarget.namespace ?? "",
    });
  };

  const clusterHealthColor = (
    status: string | undefined,
  ): string => {
    switch (status) {
      case "healthy":
        return "text-green-500";
      case "degraded":
        return "text-yellow-500";
      case "unhealthy":
        return "text-red-500";
      default:
        return "text-muted-foreground";
    }
  };

  const isLoading = loading || dataLoading;

  // ── Render ──

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Link
          href="/workspaces"
          className="transition-colors hover:text-foreground"
        >
          Workspaces
        </Link>
        <span>/</span>
        <Link
          href={`/workspaces/${workspaceId}`}
          className="transition-colors hover:text-foreground"
        >
          Workspace
        </Link>
        <span>/</span>
        <span className="text-foreground">Namespace Dashboard</span>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            Namespace Dashboard
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            View Kubernetes resources deployed in this workspace&apos;s namespace.
          </p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link href={`/workspaces/${workspaceId}`}>
            <ChevronLeft className="h-4 w-4" />
            Back to Workspace
          </Link>
        </Button>
      </div>

      {/* Error banner */}
      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* ── Environment Selector ── */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <label
                htmlFor="env-select"
                className="text-sm font-medium text-foreground"
              >
                Environment:
              </label>
              <select
                id="env-select"
                className="rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"
                value={selectedTarget?.id ?? ""}
                onChange={handleEnvironmentChange}
              >
                {deployTargets.length === 0 ? (
                  <option value="" disabled>
                    {loading ? "Loading..." : "No deploy targets"}
                  </option>
                ) : (
                  deployTargets.map((dt) => (
                    <option key={dt.id} value={dt.id}>
                      {dt.environment.charAt(0).toUpperCase() +
                        dt.environment.slice(1)}{" "}
                      {dt.cluster_name ? `(${dt.cluster_name})` : ""}
                      {dt.namespace ? ` — ${dt.namespace}` : ""}
                    </option>
                  ))
                )}
              </select>
            </div>

            {selectedTarget && (
              <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                {selectedTarget.cluster_name && (
                  <span>
                    Cluster:{" "}
                    <span className="font-medium text-foreground">
                      {selectedTarget.cluster_name}
                    </span>
                  </span>
                )}
                {selectedTarget.namespace && (
                  <span>
                    Namespace:{" "}
                    <span className="font-medium text-foreground">
                      {selectedTarget.namespace}
                    </span>
                  </span>
                )}
                {selectedTarget.cluster_health_status && (
                  <span className="flex items-center gap-1">
                    Health:{" "}
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 font-medium",
                        clusterHealthColor(selectedTarget.cluster_health_status),
                      )}
                    >
                      <span
                        className={cn(
                          "inline-block h-2 w-2 rounded-full",
                          selectedTarget.cluster_health_status === "healthy" &&
                            "bg-green-500",
                          selectedTarget.cluster_health_status === "degraded" &&
                            "bg-yellow-500",
                          selectedTarget.cluster_health_status === "unhealthy" &&
                            "bg-red-500",
                        )}
                      />
                      {selectedTarget.cluster_health_status}
                    </span>
                  </span>
                )}
              </div>
            )}

            <div className="ml-auto flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={fetchNamespaceData}
                disabled={isLoading || !selectedTarget}
              >
                <RefreshCw
                  className={cn(
                    "h-3.5 w-3.5",
                    dataLoading && "animate-spin",
                  )}
                />
                Refresh
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── Stats Cards Row ── */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {isLoading && !namespaceData ? (
          <>
            {[...Array(4)].map((_, i) => (
              <Card key={i}>
                <CardContent className="p-4">
                  <div className="animate-pulse space-y-2">
                    <div className="h-3 w-16 rounded bg-secondary" />
                    <div className="h-7 w-12 rounded bg-secondary" />
                  </div>
                </CardContent>
              </Card>
            ))}
          </>
        ) : (
          <>
            <StatCard
              label="Pods"
              value={namespaceData?.stats.pods ?? 0}
              sub={namespaceData?.stats.cpuTotal ? `CPU: ${namespaceData.stats.cpuTotal}` : undefined}
            />
            <StatCard
              label="Deployments"
              value={namespaceData?.stats.deployments ?? 0}
            />
            <StatCard
              label="Services"
              value={namespaceData?.stats.services ?? 0}
            />
            <StatCard
              label="PVCs"
              value={namespaceData?.stats.pvcs ?? 0}
              sub={namespaceData?.stats.memoryTotal ? `Mem: ${namespaceData.stats.memoryTotal}` : undefined}
            />
          </>
        )}
      </div>

      {/* ── Tabs ── */}
      {!selectedTarget ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12">
            <AlertTriangle className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {loading
                ? "Loading deploy targets..."
                : "No deploy targets configured. Set up a cluster binding in Workspace Settings."}
            </p>
          </CardContent>
        </Card>
      ) : !selectedTarget.namespace ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12">
            <AlertTriangle className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              This deploy target has no namespace assigned.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Tabs defaultValue="pods">
          <TabsList>
            <TabsTrigger value="pods">
              Pods
              {namespaceData && (
                <span className="ml-1.5 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-medium tabular-nums">
                  {namespaceData.stats.pods}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="deployments">
              Deployments
              {namespaceData && (
                <span className="ml-1.5 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-medium tabular-nums">
                  {namespaceData.stats.deployments}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="services">
              Services
              {namespaceData && (
                <span className="ml-1.5 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-medium tabular-nums">
                  {namespaceData.stats.services}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="pvcs">
              PVCs
              {namespaceData && (
                <span className="ml-1.5 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-medium tabular-nums">
                  {namespaceData.stats.pvcs}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="events">
              Events
              {namespaceData && (
                <span className="ml-1.5 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-medium tabular-nums">
                  {namespaceData.events.length}
                </span>
              )}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="pods">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">Pods</CardTitle>
              </CardHeader>
              <CardContent>
                {isLoading && !namespaceData ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <PodsTable
                    pods={namespaceData?.pods ?? []}
                    onViewLogs={handleViewLogs}
                  />
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="deployments">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">
                  Deployments
                </CardTitle>
              </CardHeader>
              <CardContent>
                {isLoading && !namespaceData ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <DeploymentsTable
                    deployments={namespaceData?.deployments ?? []}
                  />
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="services">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">
                  Services
                </CardTitle>
              </CardHeader>
              <CardContent>
                {isLoading && !namespaceData ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <ServicesTable services={namespaceData?.services ?? []} />
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="pvcs">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">
                  Persistent Volume Claims
                </CardTitle>
              </CardHeader>
              <CardContent>
                {isLoading && !namespaceData ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <PVCsTable pvcs={namespaceData?.pvcs ?? []} />
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="events">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">Events</CardTitle>
              </CardHeader>
              <CardContent>
                {isLoading && !namespaceData ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <EventsTable events={namespaceData?.events ?? []} />
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}

      {/* ── Logs Modal ── */}
      {logsModal.open && (
        <PodLogsModal
          workspaceId={workspaceId}
          clusterId={logsModal.clusterId}
          namespace={logsModal.namespace}
          podName={logsModal.pod}
          open={logsModal.open}
          onOpenChange={(open) =>
            setLogsModal((prev) => ({ ...prev, open }))
          }
        />
      )}
    </div>
  );
}
