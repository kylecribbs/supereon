"use client";

import { useState, useEffect, useCallback, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { Loader2, ArrowLeft, Server } from "lucide-react";
import Link from "next/link";

// ── Template options ──

const TEMPLATES = [
  { value: "", label: "Blank" },
  { value: "AI Chatbot", label: "AI Chatbot" },
  { value: "RAG Pipeline", label: "RAG Pipeline" },
  { value: "API Server", label: "API Server" },
  { value: "Custom", label: "Custom" },
] as const;

// ── Environment configs ──

const ENVIRONMENTS = [
  { key: "dev", label: "Development", color: "bg-blue-500/10 text-blue-400 border-blue-500/20" },
  { key: "staging", label: "Staging", color: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20" },
  { key: "production", label: "Production", color: "bg-red-500/10 text-red-400 border-red-500/20" },
] as const;

type DeployEnvironment = "dev" | "staging" | "production";

// ── Cluster type (what we get from API) ──

interface ClusterOption {
  id: string;
  name: string;
  slug: string;
  endpoint: string;
  health_status: string;
  region: string | null;
  tags: Record<string, string>;
  is_active: boolean;
}

// ── Input styles ──

const inputClass =
  "flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:border-ring disabled:cursor-not-allowed disabled:opacity-50";

const selectClass =
  "flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:border-ring disabled:cursor-not-allowed disabled:opacity-50 appearance-none";

const textareaClass =
  "flex min-h-[80px] w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:border-ring disabled:cursor-not-allowed disabled:opacity-50";

const labelClass = "text-sm font-medium text-foreground";

// ── Health dot ──

function HealthDot({ status }: { status: string }) {
  const color =
    status === "healthy" ? "bg-green-400" :
    status === "degraded" ? "bg-yellow-400" :
    status === "unhealthy" ? "bg-red-400" :
    "bg-gray-400";
  return <span className={cn("inline-block h-2 w-2 rounded-full", color)} />;
}

// ── Page ──

export default function NewWorkspacePage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [template, setTemplate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Cluster data
  const [clusters, setClusters] = useState<ClusterOption[]>([]);
  const [clustersLoading, setClustersLoading] = useState(true);

  // Deploy target selections: environment → cluster_id
  const [deployTargets, setDeployTargets] = useState<Record<DeployEnvironment, string>>({
    dev: "",
    staging: "",
    production: "",
  });

  // Load available clusters
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/admin/clusters");
        if (res.ok) {
          const body = await res.json();
          const active = (body.data as ClusterOption[]).filter((c) => c.is_active);
          setClusters(active);

          // Pre-select the local cluster for all environments if it exists
          const localCluster = active.find(
            (c) => c.slug === "local" || c.tags?.["auto-registered"] === "true",
          );
          if (localCluster) {
            setDeployTargets({
              dev: localCluster.id,
              staging: localCluster.id,
              production: localCluster.id,
            });
          } else if (active.length === 1) {
            // If only one cluster, pre-select it
            setDeployTargets({
              dev: active[0]!.id,
              staging: active[0]!.id,
              production: active[0]!.id,
            });
          }
        }
      } catch {
        // Clusters are optional at this point — can be configured later
      } finally {
        setClustersLoading(false);
      }
    })();
  }, []);

  const handleDeployTargetChange = (env: DeployEnvironment, clusterId: string) => {
    setDeployTargets((prev) => ({ ...prev, [env]: clusterId }));
  };

  const handleSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      setError(null);

      if (!name.trim()) {
        setError("Workspace name is required");
        return;
      }

      setLoading(true);

      try {
        // Build deploy_targets array from selections
        const deployTargetsPayload = Object.entries(deployTargets)
          .filter(([, clusterId]) => clusterId)
          .map(([environment, cluster_id]) => ({
            cluster_id,
            environment,
          }));

        const res = await fetch("/api/workspaces", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim() || undefined,
            template: template || undefined,
            deploy_targets: deployTargetsPayload.length > 0 ? deployTargetsPayload : undefined,
          }),
        });

        const body = await res.json();

        if (!res.ok) {
          throw new Error(
            body?.error?.message ?? "Failed to create workspace",
          );
        }

        router.push(`/workspaces/${body.data.id}`);
        router.refresh();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "An unexpected error occurred",
        );
      } finally {
        setLoading(false);
      }
    },
    [name, description, template, deployTargets, router],
  );

  // Check if we have at least one cluster selected
  const hasAnyCluster = clusters.length > 0;
  const localCluster = clusters.find(
    (c) => c.slug === "local" || c.tags?.["auto-registered"] === "true",
  );

  return (
    <div className="mx-auto max-w-2xl space-y-8 p-6">
      {/* Back link */}
      <Link
        href="/workspaces"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to workspaces
      </Link>

      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">
          Create Workspace
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Set up a new development workspace for AI-powered application building.
        </p>
      </div>

      {/* Form card */}
      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-lg border border-border bg-card p-6"
      >
        {/* Name */}
        <div className="space-y-2">
          <label htmlFor="name" className={labelClass}>
            Name <span className="text-destructive">*</span>
          </label>
          <input
            id="name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="my-ai-app"
            className={inputClass}
            required
            autoFocus
          />
        </div>

        {/* Description */}
        <div className="space-y-2">
          <label htmlFor="description" className={labelClass}>
            Description
          </label>
          <textarea
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What will this workspace build?"
            className={textareaClass}
            rows={3}
          />
        </div>

        {/* Template */}
        <div className="space-y-2">
          <label className={labelClass}>Template</label>
          <div className="grid gap-2 sm:grid-cols-2">
            {TEMPLATES.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => setTemplate(t.value)}
                className={cn(
                  "flex items-center justify-center rounded-lg border px-4 py-3 text-sm font-medium transition-all",
                  template === t.value
                    ? "border-ring bg-accent text-accent-foreground"
                    : "border-border bg-background text-muted-foreground hover:border-muted-foreground/50",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Deploy Targets */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className={labelClass}>Deployment Targets</label>
            {localCluster && (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <HealthDot status={localCluster.health_status} />
                Local cluster auto-configured
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Choose which Kubernetes cluster to use for each environment.
            {!hasAnyCluster && !clustersLoading && (
              <span className="text-yellow-400"> No clusters registered yet — </span>
            )}
            {!hasAnyCluster && !clustersLoading && (
              <Link href="/admin/clusters" className="text-primary hover:underline">
                register one first
              </Link>
            )}
          </p>

          {clustersLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading clusters...
            </div>
          ) : hasAnyCluster ? (
            <div className="space-y-3">
              {ENVIRONMENTS.map((env) => (
                <div
                  key={env.key}
                  className="flex items-center gap-3 rounded-lg border border-border p-3"
                >
                  {/* Environment badge */}
                  <span
                    className={cn(
                      "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
                      env.color,
                    )}
                  >
                    {env.label}
                  </span>

                  {/* Cluster selector */}
                  <select
                    value={deployTargets[env.key as DeployEnvironment]}
                    onChange={(e) =>
                      handleDeployTargetChange(env.key as DeployEnvironment, e.target.value)
                    }
                    className={cn(selectClass, "flex-1")}
                  >
                    <option value="">— No cluster —</option>
                    {clusters.map((cluster) => (
                      <option key={cluster.id} value={cluster.id}>
                        {cluster.name}
                        {cluster.region ? ` (${cluster.region})` : ""}
                        {cluster.slug === "local" ? " — local" : ""}
                        {cluster.health_status === "healthy" ? " ✓" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
              <Server className="mx-auto h-8 w-8 mb-2 text-muted-foreground/50" />
              No clusters registered.{" "}
              <Link href="/admin/clusters" className="text-primary hover:underline">
                Add a cluster
              </Link>{" "}
              or it will use the auto-configured local cluster.
            </div>
          )}
        </div>

        {/* Error */}
        {error && (
          <div className="rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            {error}
          </div>
        )}

        {/* Submit */}
        <div className="flex items-center justify-end gap-3">
          <Link
            href="/workspaces"
            className="inline-flex items-center justify-center rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 disabled:pointer-events-none"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {loading ? "Creating..." : "Create Workspace"}
          </button>
        </div>
      </form>
    </div>
  );
}
