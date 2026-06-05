"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { Workspace } from "@/types";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Cpu,
  MemoryStick,
  Activity,
  RotateCcw,
  Play,
  Square,
  FileText,
  Terminal,
  Loader2,
  RefreshCw,
  AlertTriangle,
  ChevronLeft,
} from "lucide-react";

// ── Types ──

interface MetricsData {
  cpu: string;
  memory: string;
  status: string;
  restarts: number;
  age: string;
}

interface LogsData {
  logs: string[];
  pod: string | null;
}

// ── Status badge colors ──

const statusColors: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  running: "default",
  stopped: "secondary",
  error: "destructive",
  unknown: "outline",
};

const statusLabels: Record<string, string> = {
  running: "Running",
  stopped: "Stopped",
  error: "Error",
  unknown: "Unknown",
};

// ── Progress bar ──

function ProgressBar({ value, max = 100, variant = "default" }: { value: number; max?: number; variant?: "default" | "warning" | "danger" }) {
  const pct = Math.min(Math.max((value / max) * 100, 0), 100);
  const barColor =
    variant === "danger"
      ? "bg-red-500"
      : variant === "warning"
        ? "bg-yellow-500"
        : "bg-primary";
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
      <div
        className={cn("h-full rounded-full transition-all duration-500", barColor)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

// ── Metrics Card ──

function MetricsCard({
  icon: Icon,
  label,
  value,
  subvalue,
  progress,
  progressVariant,
  badge,
}: {
  icon: React.FC<{ className?: string }>;
  label: string;
  value: string | number;
  subvalue?: string;
  progress?: { value: number; max: number };
  progressVariant?: "default" | "warning" | "danger";
  badge?: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">{label}</p>
            <p className="text-xl font-bold text-foreground">{value}</p>
            {badge ? (
              <div className="mt-1">{badge}</div>
            ) : subvalue ? (
              <p className="text-xs text-muted-foreground">{subvalue}</p>
            ) : null}
          </div>
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary">
            <Icon className="h-4 w-4 text-muted-foreground" />
          </div>
        </div>
        {progress && (
          <div className="mt-3">
            <ProgressBar
              value={progress.value}
              max={progress.max}
              variant={progressVariant}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ── Logs Modal ──

function LogsModal({
  workspaceId,
  open,
  onOpenChange,
}: {
  workspaceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [logs, setLogs] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(false);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/logs?tail=200`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Failed to fetch logs");
      }
      const json: { data: LogsData } = await res.json();
      setLogs(json.data.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    if (open) {
      fetchLogs();
    }
  }, [open, fetchLogs]);

  useEffect(() => {
    if (!autoRefresh || !open) return;
    const interval = setInterval(fetchLogs, 5000);
    return () => clearInterval(interval);
  }, [autoRefresh, open, fetchLogs]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Pod Logs</DialogTitle>
          <DialogDescription>
            Recent log output from the workspace container.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchLogs}
            disabled={loading}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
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
        <div className="mt-2 max-h-[60vh] overflow-auto rounded-lg bg-black p-4 font-mono text-xs leading-relaxed text-green-400">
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

// ── Confirm Dialog ──

function ConfirmDialog({
  title,
  description,
  open,
  onConfirm,
  onCancel,
  loading,
}: {
  title: string;
  description: string;
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  loading: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onCancel(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel} disabled={loading}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={onConfirm}
            disabled={loading}
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Confirm
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── Props ──

interface WorkspaceDashboardProps {
  workspace: Workspace;
}

// ── Main Component ──

export function WorkspaceDashboard({ workspace }: WorkspaceDashboardProps) {
  const router = useRouter();
  const [metrics, setMetrics] = useState<MetricsData | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logsOpen, setLogsOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<string | null>(null);

  // Fetch metrics on mount and poll every 10s
  const fetchMetrics = useCallback(async () => {
    try {
      const res = await fetch(`/api/workspaces/${workspace.id}/metrics`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Failed to fetch metrics");
      }
      const json: { data: MetricsData } = await res.json();
      setMetrics(json.data);
    } catch (err) {
      console.error("[dashboard] metrics error:", err);
    } finally {
      setMetricsLoading(false);
    }
  }, [workspace.id]);

  useEffect(() => {
    fetchMetrics();
    const interval = setInterval(fetchMetrics, 10000);
    return () => clearInterval(interval);
  }, [fetchMetrics]);

  const handleAction = useCallback(
    async (action: string) => {
      setActionLoading(action);
      setError(null);
      setConfirmAction(null);

      try {
        const res = await fetch(`/api/workspaces/${workspace.id}/${action}`, {
          method: "POST",
        });

        if (!res.ok) {
          const body = await res.json().catch(() => null);
          throw new Error(
            body?.error?.message ?? `Failed to ${action} workspace`,
          );
        }

        router.refresh();
        // Re-fetch metrics after action
        setTimeout(fetchMetrics, 2000);
      } catch (err) {
        setError(err instanceof Error ? err.message : "An error occurred");
      } finally {
        setActionLoading(null);
      }
    },
    [workspace.id, router, fetchMetrics],
  );

  const isRunning = workspace.status === "running";
  const isStopped = workspace.status === "stopped";

  // Parse CPU percentage (value like "500m" → 50% of 1 core)
  const cpuValue = metrics?.cpu && metrics.cpu !== "—"
    ? parseInt(metrics.cpu, 10) || 0
    : 0;
  const cpuPct = Math.min(Math.round((cpuValue / 1000) * 100), 100);

  // Parse memory value (value like "128Mi" → convert to MiB)
  let memValue = 0;
  let memMax = 2048; // default 2Gi limit
  if (metrics?.memory && metrics.memory !== "—") {
    const memMatch = metrics.memory.match(/^(\d+(?:\.\d+)?)\s*(Ki|Mi|Gi)?$/i);
    if (memMatch) {
      const num = parseFloat(memMatch[1]!);
      const unit = (memMatch[2] ?? "").toLowerCase();
      if (unit === "gi") {
        memValue = Math.round(num * 1024);
      } else if (unit === "ki") {
        memValue = Math.round(num / 1024);
      } else {
        memValue = Math.round(num);
      }
    }
  }
  const memPct = Math.min(Math.round((memValue / memMax) * 100), 100);

  const memDisplay = metrics?.memory ?? "—";
  const memDisplayMax = `${Math.round(memMax / 1024)}Gi`;

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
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
          href={`/workspaces/${workspace.id}`}
          className="transition-colors hover:text-foreground"
        >
          {workspace.name}
        </Link>
        <span>/</span>
        <span className="text-foreground">Dashboard</span>
      </div>

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Resource metrics and controls for {workspace.name}
          </p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link href={`/workspaces/${workspace.id}`}>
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

      {/* ── Metrics Cards Row ── */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {metricsLoading ? (
          <>
            {[...Array(5)].map((_, i) => (
              <Card key={i}>
                <CardContent className="p-4">
                  <div className="animate-pulse space-y-2">
                    <div className="h-3 w-16 rounded bg-secondary" />
                    <div className="h-6 w-20 rounded bg-secondary" />
                  </div>
                </CardContent>
              </Card>
            ))}
          </>
        ) : (
          <>
            <MetricsCard
              icon={Cpu}
              label="CPU Usage"
              value={metrics?.cpu && metrics.cpu !== "—" ? `${metrics.cpu}` : "—"}
              subvalue={metrics?.cpu && metrics.cpu !== "—" ? `${cpuPct}% of 1 core` : undefined}
              progress={metrics?.cpu && metrics.cpu !== "—" ? { value: cpuValue, max: 1000 } : undefined}
              progressVariant={cpuPct > 80 ? "danger" : cpuPct > 50 ? "warning" : "default"}
            />
            <MetricsCard
              icon={MemoryStick}
              label="Memory Usage"
              value={memDisplay}
              subvalue={metrics?.memory && metrics.memory !== "—" ? `of ${memDisplayMax}` : undefined}
              progress={metrics?.memory && metrics.memory !== "—" ? { value: memValue, max: memMax } : undefined}
              progressVariant={memPct > 80 ? "danger" : memPct > 50 ? "warning" : "default"}
            />
            <MetricsCard
              icon={Activity}
              label="Pod Status"
              value={metrics ? (statusLabels[metrics.status] ?? "Unknown") : "—"}
              badge={
                <Badge
                  variant={statusColors[metrics?.status ?? "unknown"] ?? "outline"}
                >
                  {metrics?.status ?? "unknown"}
                </Badge>
              }
            />
            <MetricsCard
              icon={RotateCcw}
              label="Restarts"
              value={metrics?.restarts ?? 0}
            />
            <MetricsCard
              icon={Terminal}
              label="Age"
              value={metrics?.age ?? "—"}
            />
          </>
        )}
      </div>

      {/* ── Actions Card ── */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">Actions</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-2">
            {/* Restart */}
            <Button
              variant="outline"
              size="sm"
              disabled={actionLoading !== null || !isRunning}
              onClick={() => setConfirmAction("restart")}
            >
              {actionLoading === "restart" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RotateCcw className="h-4 w-4" />
              )}
              Restart Pod
            </Button>

            {/* Scale to 0 (Stop) */}
            <Button
              variant="outline"
              size="sm"
              disabled={actionLoading !== null || !isRunning}
              onClick={() => setConfirmAction("stop")}
            >
              {actionLoading === "stop" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Square className="h-4 w-4" />
              )}
              Scale to 0 (Stop)
            </Button>

            {/* Scale to 1 (Start) */}
            <Button
              variant="outline"
              size="sm"
              disabled={actionLoading !== null || !isStopped}
              onClick={() => handleAction("start")}
            >
              {actionLoading === "start" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              Scale to 1 (Start)
            </Button>

            {/* View Logs */}
            <Button
              variant="outline"
              size="sm"
              disabled={actionLoading !== null}
              onClick={() => setLogsOpen(true)}
            >
              <FileText className="h-4 w-4" />
              View Logs
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* ── Info Card ── */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">Info</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <InfoItem label="Pod Name" value={workspace.container_pod} />
            <InfoItem label="Namespace" value={workspace.k8s_namespace} />
            <InfoItem label="Agent URL" value={workspace.agent_url} />
            <InfoItem label="IDE URL" value={workspace.ide_url} />
          </dl>
        </CardContent>
      </Card>

      {/* ── Logs Modal ── */}
      <LogsModal
        workspaceId={workspace.id}
        open={logsOpen}
        onOpenChange={setLogsOpen}
      />

      {/* ── Confirm Dialog ── */}
      {confirmAction === "restart" && (
        <ConfirmDialog
          title="Restart Pod"
          description="This will restart the workspace container. The workspace will be unavailable for a few seconds."
          open={true}
          loading={actionLoading === "restart"}
          onConfirm={() => handleAction("restart")}
          onCancel={() => setConfirmAction(null)}
        />
      )}
      {confirmAction === "stop" && (
        <ConfirmDialog
          title="Stop Workspace"
          description="This will scale the deployment to 0 replicas. The workspace will be stopped and won't accept connections."
          open={true}
          loading={actionLoading === "stop"}
          onConfirm={() => handleAction("stop")}
          onCancel={() => setConfirmAction(null)}
        />
      )}
    </div>
  );
}

// ── Info Item ──

function InfoItem({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) {
  if (!value) return null;
  return (
    <div className="space-y-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm text-foreground">{value}</dd>
    </div>
  );
}
