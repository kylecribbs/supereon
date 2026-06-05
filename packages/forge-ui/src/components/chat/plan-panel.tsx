"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  FileCode,
  Loader2,
  Plus,
  Pause,
  Play,
  SkipForward,
  XCircle,
} from "lucide-react";
import { ParticlePlan, ParticleStep, PlanStatus, StepStatus } from "@/types";
import { cn } from "@/lib/utils";

interface PlanPanelProps {
  plan: ParticlePlan | null;
  steps: ParticleStep[];
  progress: {
    total: number;
    completed: number;
    failed: number;
    pending: number;
    inProgress: number;
  } | null;
  onStepClick?: (step: ParticleStep) => void;
  onCreatePlan?: (title: string, description: string) => Promise<void>;
  onAdvanceStep?: (stepId: string) => Promise<void>;
  onPausePlan?: () => Promise<void>;
  onResumePlan?: () => Promise<void>;
}

const planStatusConfig: Record<
  PlanStatus,
  { label: string; classes: string }
> = {
  draft: {
    label: "Draft",
    classes:
      "bg-gray-100 text-gray-700 border-gray-200",
  },
  in_progress: {
    label: "In Progress",
    classes:
      "bg-blue-50 text-blue-700 border-blue-200",
  },
  completed: {
    label: "Completed",
    classes:
      "bg-green-50 text-green-700 border-green-200",
  },
  abandoned: {
    label: "Abandoned",
    classes: "bg-red-50 text-red-700 border-red-200",
  },
  paused: {
    label: "Paused",
    classes:
      "bg-yellow-50 text-yellow-700 border-yellow-200",
  },
};

const stepStatusConfig: Record<
  StepStatus,
  {
    icon: React.ReactNode;
    color: string;
    timelineColor: string;
  }
> = {
  completed: {
    icon: <CheckCircle2 className="w-5 h-5" />,
    color: "text-green-500",
    timelineColor: "bg-green-500",
  },
  in_progress: {
    icon: <Loader2 className="w-5 h-5 animate-spin" />,
    color: "text-blue-500",
    timelineColor: "bg-blue-500",
  },
  pending: {
    icon: <Circle className="w-5 h-5" />,
    color: "text-gray-400",
    timelineColor: "bg-gray-300",
  },
  failed: {
    icon: <XCircle className="w-5 h-5" />,
    color: "text-red-500",
    timelineColor: "bg-red-500",
  },
  skipped: {
    icon: (
      <span className="w-5 h-5 flex items-center justify-center text-gray-400 font-bold text-lg leading-none select-none">
        −
      </span>
    ),
    color: "text-gray-400",
    timelineColor: "bg-gray-300",
  },
  cancelled: {
    icon: <XCircle className="w-5 h-5" />,
    color: "text-gray-400",
    timelineColor: "bg-gray-300",
  },
};

function formatStepTimestamp(step: ParticleStep): string | null {
  if (step.completed_at) {
    return new Date(step.completed_at).toLocaleString();
  }
  if (step.started_at) {
    return new Date(step.started_at).toLocaleString();
  }
  return null;
}

export function PlanPanel({
  plan,
  steps,
  progress,
  onStepClick,
  onCreatePlan,
  onAdvanceStep,
  onPausePlan,
  onResumePlan,
}: PlanPanelProps) {
  const [expandedSteps, setExpandedSteps] = useState<Set<string>>(new Set());
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newPlanTitle, setNewPlanTitle] = useState("");
  const [newPlanDesc, setNewPlanDesc] = useState("");
  const [creating, setCreating] = useState(false);
  const [advancingStepId, setAdvancingStepId] = useState<string | null>(null);

  const toggleStep = (stepId: string) => {
    setExpandedSteps((prev) => {
      const next = new Set(prev);
      if (next.has(stepId)) {
        next.delete(stepId);
      } else {
        next.add(stepId);
      }
      return next;
    });
  };

  const percentage =
    progress && progress.total > 0
      ? Math.round((progress.completed / progress.total) * 100)
      : 0;

  if (!plan) {
    return (
      <div className="h-full flex flex-col bg-white border-l border-gray-200">
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
          <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center mb-4">
            <FileCode className="w-6 h-6 text-gray-400" />
          </div>
          <h3 className="text-sm font-semibold text-gray-900 mb-1">
            No active plan
          </h3>
          <p className="text-sm text-gray-500 max-w-xs mb-4">
            Ask the AI to create a plan, or create one manually.
          </p>
          {onCreatePlan && !showCreateForm && (
            <button
              onClick={() => setShowCreateForm(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Plan
            </button>
          )}
          {showCreateForm && (
            <div className="w-full max-w-xs space-y-3">
              <input
                type="text"
                placeholder="Plan title"
                value={newPlanTitle}
                onChange={(e) => setNewPlanTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                autoFocus
              />
              <textarea
                placeholder="Description (optional)"
                value={newPlanDesc}
                onChange={(e) => setNewPlanDesc(e.target.value)}
                rows={2}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 resize-none"
              />
              <div className="flex gap-2">
                <button
                  onClick={async () => {
                    if (!newPlanTitle.trim() || !onCreatePlan) return;
                    setCreating(true);
                    try {
                      await onCreatePlan(newPlanTitle.trim(), newPlanDesc.trim());
                      setNewPlanTitle("");
                      setNewPlanDesc("");
                      setShowCreateForm(false);
                    } finally {
                      setCreating(false);
                    }
                  }}
                  disabled={!newPlanTitle.trim() || creating}
                  className="flex-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {creating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin mx-auto" />
                  ) : (
                    "Create"
                  )}
                </button>
                <button
                  onClick={() => {
                    setShowCreateForm(false);
                    setNewPlanTitle("");
                    setNewPlanDesc("");
                  }}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const status = planStatusConfig[plan.status];
  const sortedSteps = [...steps].sort((a, b) => a.sort_order - b.sort_order);

  return (
    <div className="h-full flex flex-col bg-white border-l border-gray-200">
      {/* Header */}
      <div className="px-5 py-4 border-b border-gray-100 shrink-0">
        <div className="flex items-start justify-between gap-3 mb-3">
          <h2 className="text-base font-semibold text-gray-900 leading-tight">
            {plan.title}
          </h2>
          <div className="flex items-center gap-1.5 shrink-0">
            {plan.status === "in_progress" && onPausePlan && (
              <button
                onClick={onPausePlan}
                title="Pause plan"
                className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
              >
                <Pause className="w-4 h-4" />
              </button>
            )}
            {plan.status === "paused" && onResumePlan && (
              <button
                onClick={onResumePlan}
                title="Resume plan"
                className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
              >
                <Play className="w-4 h-4" />
              </button>
            )}
            <span
              className={cn(
                "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border shrink-0",
                status.classes
              )}
            >
              {status.label}
            </span>
          </div>
        </div>

        {plan.description && (
          <p className="text-sm text-gray-500 mb-3 line-clamp-2">
            {plan.description}
          </p>
        )}

        {/* Progress */}
        {progress && progress.total > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-gray-600 font-medium">
                {progress.completed} of {progress.total} steps completed
              </span>
              <span className="text-gray-500">{percentage}%</span>
            </div>
            <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-green-500 rounded-full transition-all duration-500 ease-out"
                style={{ width: `${percentage}%` }}
              />
            </div>
            <div className="flex items-center gap-3 text-xs text-gray-500">
              {progress.inProgress > 0 && (
                <span className="flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin text-blue-500" />
                  {progress.inProgress} in progress
                </span>
              )}
              {progress.failed > 0 && (
                <span className="flex items-center gap-1">
                  <XCircle className="w-3 h-3 text-red-500" />
                  {progress.failed} failed
                </span>
              )}
              {progress.pending > 0 && (
                <span className="flex items-center gap-1">
                  <Circle className="w-3 h-3 text-gray-400" />
                  {progress.pending} pending
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Steps */}
      <div className="flex-1 overflow-y-auto px-5 py-4">
        {sortedSteps.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <Circle className="w-8 h-8 text-gray-300 mb-2" />
            <p className="text-sm text-gray-500">No steps defined yet.</p>
          </div>
        ) : (
          <div className="relative">
            {/* Timeline connector */}
            <div className="absolute left-[9px] top-2 bottom-4 w-0.5 bg-gray-200" />

            <div className="space-y-1">
              {sortedSteps.map((step) => {
                const config = stepStatusConfig[step.status];
                const isExpanded = expandedSteps.has(step.id);
                const timestamp = formatStepTimestamp(step);
                const hasDetails =
                  Boolean(step.result_summary) ||
                  (step.file_changes && step.file_changes.length > 0);

                return (
                  <div key={step.id} className="relative">
                    {/* Status icon on timeline */}
                    <div
                      className={cn(
                        "absolute left-0 top-3 z-10 flex items-center justify-center bg-white rounded-full",
                        config.color
                      )}
                    >
                      {config.icon}
                    </div>

                    {/* Step card */}
                    <div
                      className={cn(
                        "ml-7 rounded-lg border transition-all duration-200",
                        onStepClick || hasDetails
                          ? "cursor-pointer hover:bg-gray-50 hover:border-gray-300"
                          : "",
                        isExpanded
                          ? "bg-gray-50 border-gray-200"
                          : "border-transparent"
                      )}
                      onClick={() => {
                        onStepClick?.(step);
                        if (hasDetails) toggleStep(step.id);
                      }}
                    >
                      <div className="px-3 py-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4
                                className={cn(
                                  "text-sm font-medium",
                                  step.status === "completed"
                                    ? "text-gray-900"
                                    : "text-gray-700"
                                )}
                              >
                                {step.title}
                              </h4>
                              {step.agent_slug && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-100">
                                  {step.agent_slug}
                                </span>
                              )}
                            </div>
                            {step.description && (
                              <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">
                                {step.description}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {step.file_changes &&
                              step.file_changes.length > 0 && (
                                <span className="inline-flex items-center gap-1 text-xs text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                                  <FileCode className="w-3 h-3" />
                                  {step.file_changes.length}
                                </span>
                              )}
                            {onAdvanceStep && (step.status === "pending" || step.status === "in_progress") && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setAdvancingStepId(step.id);
                                  onAdvanceStep(step.id).finally(() => setAdvancingStepId(null));
                                }}
                                disabled={advancingStepId === step.id}
                                title={step.status === "pending" ? "Start step" : "Complete step"}
                                className="p-1 rounded hover:bg-indigo-50 text-gray-400 hover:text-indigo-600 transition-colors"
                              >
                                {advancingStepId === step.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <SkipForward className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                            {hasDetails && (
                              <div className="text-gray-400">
                                {isExpanded ? (
                                  <ChevronDown className="w-4 h-4" />
                                ) : (
                                  <ChevronRight className="w-4 h-4" />
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {timestamp && (
                          <div className="flex items-center gap-1 mt-1.5 text-xs text-gray-400">
                            <Clock className="w-3 h-3" />
                            <span>{timestamp}</span>
                          </div>
                        )}
                      </div>

                      {/* Expanded details */}
                      {isExpanded && hasDetails && (
                        <div className="px-3 pb-3 border-t border-gray-200/60">
                          {step.result_summary && (
                            <div className="pt-2">
                              <h5 className="text-xs font-semibold text-gray-700 mb-1">
                                Result
                              </h5>
                              <p className="text-xs text-gray-600 leading-relaxed whitespace-pre-wrap">
                                {step.result_summary}
                              </p>
                            </div>
                          )}
                          {step.file_changes &&
                            step.file_changes.length > 0 && (
                              <div
                                className={cn(
                                  "pt-2",
                                  step.result_summary && "mt-2"
                                )}
                              >
                                <h5 className="text-xs font-semibold text-gray-700 mb-1">
                                  File Changes
                                </h5>
                                <div className="space-y-1">
                                  {step.file_changes.map((change, idx) => (
                                    <div
                                      key={idx}
                                      className="flex items-center gap-2 text-xs text-gray-600"
                                    >
                                      <span
                                        className={cn(
                                          "inline-block w-1.5 h-1.5 rounded-full shrink-0",
                                          change.action === "create" &&
                                            "bg-green-400",
                                          change.action === "edit" &&
                                            "bg-blue-400",
                                          change.action === "delete" &&
                                            "bg-red-400"
                                        )}
                                      />
                                      <span className="font-mono text-gray-500 truncate">
                                        {change.path}
                                      </span>
                                      <span
                                        className={cn(
                                          "text-[10px] font-medium uppercase tracking-wide shrink-0",
                                          change.action === "create" &&
                                            "text-green-600",
                                          change.action === "edit" &&
                                            "text-blue-600",
                                          change.action === "delete" &&
                                            "text-red-600"
                                        )}
                                      >
                                        {change.action}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
