"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  ShieldCheck,
  AlertTriangle,
  ClipboardList,
  XCircle,
  RefreshCw,
  Loader2,
  Filter,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ControlStatusRow } from "./control-status";
import type { ComplianceControl, ComplianceSummary } from "@/types";

interface ComplianceDashboardProps {
  workspaceId: string;
}

interface ComplianceData {
  summary: ComplianceSummary;
  controls: ComplianceControl[];
}

export function ComplianceDashboard({
  workspaceId,
}: ComplianceDashboardProps) {
  const [data, setData] = useState<ComplianceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [familyFilter, setFamilyFilter] = useState<string>("all");
  const [runningCheck, setRunningCheck] = useState(false);

  const fetchCompliance = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch(
        `/api/workspaces/${workspaceId}/compliance`,
      );
      if (!res.ok) throw new Error("Failed to fetch compliance data");
      const json = await res.json();
      setData(json.data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load compliance data",
      );
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    fetchCompliance();
  }, [fetchCompliance]);

  const runComplianceCheck = useCallback(async () => {
    setRunningCheck(true);
    try {
      const res = await fetch(
        `/api/workspaces/${workspaceId}/compliance`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        },
      );

      if (!res.ok) {
        // Phase 1: gateway may not be available, just show message
        console.log("Compliance check initiated (Phase 1)");
      }

      // Refresh after a short delay
      setTimeout(() => {
        fetchCompliance();
        setRunningCheck(false);
      }, 2000);
    } catch {
      console.log("Compliance check note: gateway not available (Phase 1)");
      setTimeout(() => {
        fetchCompliance();
        setRunningCheck(false);
      }, 1000);
    }
  }, [workspaceId, fetchCompliance]);

  const families = useMemo(() => {
    if (!data) return [];
    const famSet = new Set(data.controls.map((c) => c.family));
    return Array.from(famSet).sort();
  }, [data]);

  const filteredControls = useMemo(() => {
    if (!data) return [];
    if (familyFilter === "all") return data.controls;
    return data.controls.filter((c) => c.family === familyFilter);
  }, [data, familyFilter]);

  const getComplianceColor = (pct: number) => {
    if (pct >= 80) return "text-green-400";
    if (pct >= 50) return "text-yellow-400";
    return "text-red-400";
  };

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
        <AlertTriangle className="h-8 w-8 text-destructive" />
        <p className="text-sm text-destructive">{error}</p>
        <button
          onClick={fetchCompliance}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <RefreshCw className="h-4 w-4" />
          Retry
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex flex-col items-center gap-3 py-12 text-center">
        <p className="text-sm text-muted-foreground">
          No compliance data available.
        </p>
        <button
          onClick={fetchCompliance}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>
    );
  }

  const { summary } = data;

  return (
    <div className="space-y-6">
      {/* Overall Compliance Percentage */}
      <div className="flex flex-col items-center rounded-lg border border-border bg-card p-8">
        <span
          className={cn(
            "text-5xl font-bold",
            getComplianceColor(summary.compliance_percentage),
          )}
        >
          {summary.compliance_percentage}%
        </span>
        <span className="mt-1 text-sm text-muted-foreground">
          Overall Compliance
        </span>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <SummaryCard
          label="Implemented"
          value={summary.implemented}
          icon={ShieldCheck}
          className="text-green-400"
        />
        <SummaryCard
          label="Partial"
          value={summary.partial}
          icon={AlertTriangle}
          className="text-yellow-400"
        />
        <SummaryCard
          label="Planned"
          value={summary.planned}
          icon={ClipboardList}
          className="text-blue-400"
        />
        <SummaryCard
          label="Not Implemented"
          value={summary.not_implemented}
          icon={XCircle}
          className="text-red-400"
        />
      </div>

      {/* Controls Table */}
      <div className="rounded-lg border border-border bg-card">
        {/* Table Header with Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h3 className="text-sm font-medium text-foreground">
            Compliance Controls
          </h3>
          <div className="flex items-center gap-3">
            {/* Family Filter */}
            <div className="flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-muted-foreground" />
              <select
                value={familyFilter}
                onChange={(e) => setFamilyFilter(e.target.value)}
                className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="all">All Families</option>
                {families.map((family) => (
                  <option key={family} value={family}>
                    {family}
                  </option>
                ))}
              </select>
            </div>

            {/* Run Check Button */}
            <button
              onClick={runComplianceCheck}
              disabled={runningCheck}
              className={cn(
                "flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors",
                "hover:bg-primary/90",
                "disabled:cursor-not-allowed disabled:opacity-50",
              )}
            >
              {runningCheck ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Running...
                </>
              ) : (
                <>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Run Compliance Check
                </>
              )}
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border">
                <th className="px-4 py-2.5 text-left text-xs font-medium uppercase text-muted-foreground">
                  ID
                </th>
                <th className="px-4 py-2.5 text-left text-xs font-medium uppercase text-muted-foreground">
                  Family
                </th>
                <th className="px-4 py-2.5 text-left text-xs font-medium uppercase text-muted-foreground">
                  Title
                </th>
                <th className="px-4 py-2.5 text-left text-xs font-medium uppercase text-muted-foreground">
                  Status
                </th>
                <th className="px-4 py-2.5 text-left text-xs font-medium uppercase text-muted-foreground">
                  Implementation
                </th>
                <th className="px-4 py-2.5 text-left text-xs font-medium uppercase text-muted-foreground">
                  Last Assessed
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredControls.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-sm text-muted-foreground"
                  >
                    No controls match the selected filter.
                  </td>
                </tr>
              ) : (
                filteredControls.map((control) => (
                  <ControlStatusRow
                    key={control.id}
                    control={control}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="border-t border-border px-4 py-2">
          <p className="text-xs text-muted-foreground">
            Showing {filteredControls.length} of {data.controls.length}{" "}
            controls
          </p>
        </div>
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  icon: Icon,
  className,
}: {
  label: string;
  value: number;
  icon: React.ElementType;
  className: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-4">
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-black/20">
        <Icon className={cn("h-5 w-5", className)} />
      </div>
      <div>
        <p className="text-2xl font-bold text-foreground">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}
