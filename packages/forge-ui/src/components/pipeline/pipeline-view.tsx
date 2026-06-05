"use client";

import { useState, useEffect, useCallback } from "react";
import {
  ArrowRight,
  RefreshCw,
  Loader2,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { StageCard } from "./stage-card";
import type { PipelineStageInfo } from "@/types";

interface PipelineViewProps {
  workspaceId: string;
}

interface PipelineData {
  workspace_id: string;
  stages: PipelineStageInfo[];
  current_stage: string | null;
}

export function PipelineView({ workspaceId }: PipelineViewProps) {
  const [pipeline, setPipeline] = useState<PipelineData | null>(null);
  const [loading, setLoading] = useState(true);
  const [promoting, setPromoting] = useState(false);
  const [promoteResult, setPromoteResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchPipeline = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch(
        `/api/workspaces/${workspaceId}/pipeline`,
      );
      if (!res.ok) throw new Error("Failed to fetch pipeline");
      const json = await res.json();
      setPipeline(json.data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load pipeline",
      );
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    fetchPipeline();
  }, [fetchPipeline]);

  const handlePromote = useCallback(async () => {
    if (!pipeline) return;
    setPromoting(true);
    setPromoteResult(null);

    try {
      const res = await fetch(
        `/api/workspaces/${workspaceId}/pipeline`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            from_environment: "dev",
            to_environment: "staging",
            image_tag: "latest",
          }),
        },
      );

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(
          (errData as { error?: string }).error ??
            "Promotion failed",
        );
      }

      const result = await res.json();
      setPromoteResult(
        (result.data as { message?: string })?.message ??
          "Promotion initiated",
      );

      // Refresh pipeline status after a delay
      setTimeout(() => {
        fetchPipeline();
        setPromoteResult(null);
      }, 2000);
    } catch (err) {
      setPromoteResult(
        `Error: ${err instanceof Error ? err.message : "Unknown error"}`,
      );
      setTimeout(() => setPromoteResult(null), 5000);
    } finally {
      setPromoting(false);
    }
  }, [workspaceId, pipeline]);

  if (loading) {
    return (
      <div className="flex h-48 items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center gap-3 py-12 text-center">
        <p className="text-sm text-destructive">{error}</p>
        <button
          onClick={fetchPipeline}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <RefreshCw className="h-4 w-4" />
          Retry
        </button>
      </div>
    );
  }

  if (!pipeline || pipeline.stages.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-12 text-center">
        <p className="text-sm text-muted-foreground">
          No pipeline data available.
        </p>
        <button
          onClick={fetchPipeline}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>
    );
  }

  // Find next pending stage for promotion
  const nextPendingStage = pipeline.stages.find(
    (s) => s.status === "pending",
  );

  return (
    <div className="space-y-6">
      {/* Pipeline Flow */}
      <div className="flex items-start gap-0 overflow-x-auto pb-2">
        {pipeline.stages.map((stage, index) => (
          <div key={stage.name} className="flex shrink-0 items-start">
            <StageCard stage={stage} />
            {index < pipeline.stages.length - 1 && (
              <div className="flex h-full items-center px-2 pt-5">
                <ChevronRight className="h-5 w-5 text-muted-foreground/40" />
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Promote Button */}
      {nextPendingStage && (
        <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-4">
          <div className="flex-1">
            <p className="text-sm font-medium text-foreground">
              Ready to Promote
            </p>
            <p className="text-xs text-muted-foreground">
              Promote to{" "}
              <span className="font-medium capitalize">
                {nextPendingStage.environment}
              </span>{" "}
              environment ({nextPendingStage.name} stage)
            </p>
          </div>
          <button
            onClick={handlePromote}
            disabled={promoting}
            className={cn(
              "flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors",
              "hover:bg-primary/90",
              "disabled:cursor-not-allowed disabled:opacity-50",
            )}
          >
            {promoting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Promoting...
              </>
            ) : (
              <>
                <ArrowRight className="h-4 w-4" />
                Promote to {nextPendingStage.environment}
              </>
            )}
          </button>
        </div>
      )}

      {/* Result message */}
      {promoteResult && (
        <div
          className={cn(
            "rounded-lg border p-3 text-sm",
            promoteResult.startsWith("Error")
              ? "border-red-500/30 bg-red-500/10 text-red-400"
              : "border-green-500/30 bg-green-500/10 text-green-400",
          )}
        >
          {promoteResult}
        </div>
      )}

      {/* Stage Logs (current running stage) */}
      {pipeline.stages
        .filter((s) => s.status === "running")
        .map((stage) => (
          <div
            key={`logs-${stage.name}`}
            className="rounded-lg border border-border bg-card"
          >
            <div className="border-b border-border px-4 py-2">
              <h3 className="text-sm font-medium capitalize text-foreground">
                {stage.name} Logs
              </h3>
            </div>
            <div className="max-h-40 overflow-y-auto p-4">
              {stage.logs.length > 0 ? (
                stage.logs.map((log, i) => (
                  <p
                    key={i}
                    className="font-mono text-xs text-muted-foreground"
                  >
                    {log}
                  </p>
                ))
              ) : (
                <p className="text-xs text-muted-foreground">
                  No logs available.
                </p>
              )}
            </div>
          </div>
        ))}
    </div>
  );
}
