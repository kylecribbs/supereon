"use client";

import { cn, formatDate, formatRelativeTime } from "@/lib/utils";
import type { Workspace, WorkspaceActivity } from "@/types";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { WorkspaceActions } from "@/components/workspace/workspace-actions";
import {
  FolderKanban,
  Activity,
  GitBranch,
  Shield,
  ExternalLink,
  Terminal,
} from "lucide-react";
import Link from "next/link";

// ── Status badge styling ──

const statusStyles: Record<string, string> = {
  running: "bg-green-500/10 text-green-400 border-green-500/20",
  stopped: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20",
  error: "bg-red-500/10 text-red-400 border-red-500/20",
  creating: "bg-blue-500/10 text-blue-400 border-blue-500/20",
  deleted: "bg-muted text-muted-foreground border-border",
};

const statusLabels: Record<string, string> = {
  running: "Running",
  stopped: "Stopped",
  error: "Error",
  creating: "Creating",
  deleted: "Deleted",
};

// ── Props ──

interface WorkspaceDetailProps {
  workspace: Workspace;
  activity: WorkspaceActivity[];
}

// ── Sidebar item ──

function DetailItem({
  label,
  value,
}: {
  label: string;
  value: string | null;
}) {
  if (!value) return null;
  return (
    <div className="space-y-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm text-foreground">{value}</dd>
    </div>
  );
}

// ── Tab link trigger ──

function TabLink({
  icon: Icon,
  label,
  href,
}: {
  icon: React.FC<{ className?: string }>;
  label: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-3 text-sm font-medium text-foreground transition-all hover:border-ring/50 hover:bg-accent"
    >
      <Icon className="h-4 w-4 text-muted-foreground" />
      {label}
      <ExternalLink className="ml-auto h-3.5 w-3.5 text-muted-foreground" />
    </Link>
  );
}

// ── Main component ──

export function WorkspaceDetail({
  workspace,
  activity,
}: WorkspaceDetailProps) {
  const isDeleted = workspace.status === "deleted";

  return (
    <div className="mx-auto max-w-6xl p-6">
      {/* Breadcrumb */}
      <div className="mb-6 text-sm text-muted-foreground">
        <Link
          href="/workspaces"
          className="transition-colors hover:text-foreground"
        >
          Workspaces
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">{workspace.name}</span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        {/* ── Main content ── */}
        <div className="space-y-6">
          {/* Header */}
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-secondary">
                <FolderKanban className="h-6 w-6 text-muted-foreground" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-foreground">
                  {workspace.name}
                </h1>
                {workspace.description && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {workspace.description}
                  </p>
                )}
              </div>
            </div>
            <span
              className={cn(
                "inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
                statusStyles[workspace.status] ?? statusStyles.error,
              )}
            >
              {statusLabels[workspace.status] ?? workspace.status}
            </span>
          </div>

          {/* Tabs */}
          <Tabs defaultValue="overview">
            <TabsList>
              <TabsTrigger value="overview">
                <Activity className="mr-1.5 h-4 w-4" />
                Overview
              </TabsTrigger>
              <TabsTrigger value="chat" disabled={isDeleted}>
                <Terminal className="mr-1.5 h-4 w-4" />
                Chat
              </TabsTrigger>
              <TabsTrigger value="pipeline" disabled={isDeleted}>
                <GitBranch className="mr-1.5 h-4 w-4" />
                Pipeline
              </TabsTrigger>
              <TabsTrigger value="compliance" disabled={isDeleted}>
                <Shield className="mr-1.5 h-4 w-4" />
                Compliance
              </TabsTrigger>
            </TabsList>

            {/* Overview Tab */}
            <TabsContent value="overview" className="space-y-6">
              {/* Actions */}
              {!isDeleted && (
                <div className="rounded-lg border border-border bg-card p-4">
                  <h3 className="mb-3 text-sm font-semibold text-foreground">
                    Actions
                  </h3>
                  <WorkspaceActions workspace={workspace} />
                </div>
              )}

              {/* Activity Log */}
              <div className="rounded-lg border border-border bg-card p-4">
                <h3 className="mb-3 text-sm font-semibold text-foreground">
                  Recent Activity
                </h3>
                {activity.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No activity yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {activity.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center gap-3 text-sm"
                      >
                        <div className="flex h-6 w-6 items-center justify-center rounded-full bg-secondary">
                          <Activity className="h-3 w-3 text-muted-foreground" />
                        </div>
                        <span className="flex-1 capitalize text-foreground">
                          {a.action}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {formatRelativeTime(a.created_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Quick links to sub-pages */}
              {!isDeleted && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <TabLink
                    icon={Terminal}
                    label="Open Chat"
                    href={`/workspaces/${workspace.id}/chat`}
                  />
                  <TabLink
                    icon={GitBranch}
                    label="Pipeline"
                    href={`/workspaces/${workspace.id}/pipeline`}
                  />
                  <TabLink
                    icon={Shield}
                    label="Compliance"
                    href={`/workspaces/${workspace.id}/compliance`}
                  />
                </div>
              )}
            </TabsContent>

            {/* Chat Tab */}
            <TabsContent value="chat">
              <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-card px-6 py-16 text-center">
                <Terminal className="h-8 w-8 text-muted-foreground" />
                <h3 className="mt-3 text-lg font-semibold text-foreground">
                  AI Chat
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Chat with an AI-powered development assistant. Ask questions, request code changes, and more.
                </p>
                <Link
                  href={`/workspaces/${workspace.id}/chat`}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  <Terminal className="h-4 w-4" />
                  Open Chat
                </Link>
              </div>
            </TabsContent>

            {/* Pipeline Tab */}
            <TabsContent value="pipeline">
              <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-card px-6 py-16 text-center">
                <GitBranch className="h-8 w-8 text-muted-foreground" />
                <h3 className="mt-3 text-lg font-semibold text-foreground">
                  Pipeline
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  View and manage your dev → test → prod pipeline.
                </p>
                <Link
                  href={`/workspaces/${workspace.id}/pipeline`}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  View Pipeline
                </Link>
              </div>
            </TabsContent>

            {/* Compliance Tab */}
            <TabsContent value="compliance">
              <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-card px-6 py-16 text-center">
                <Shield className="h-8 w-8 text-muted-foreground" />
                <h3 className="mt-3 text-lg font-semibold text-foreground">
                  Compliance
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Track compliance controls and security posture.
                </p>
                <Link
                  href={`/workspaces/${workspace.id}/compliance`}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  View Compliance
                </Link>
              </div>
            </TabsContent>
          </Tabs>
        </div>

        {/* ── Sidebar ── */}
        <aside className="space-y-4">
          <div className="rounded-lg border border-border bg-card p-4">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Workspace Info
            </h3>
            <dl className="space-y-3">
              <DetailItem label="Name" value={workspace.name} />
              <DetailItem label="Slug" value={workspace.slug} />
              {workspace.namespace && (
                <DetailItem label="Namespace" value={workspace.namespace} />
              )}
              <DetailItem label="Template" value={workspace.template} />
              {workspace.app_cr_name && (
                <DetailItem label="App CR" value={workspace.app_cr_name} />
              )}
              {workspace.container_pod && (
                <DetailItem label="Pod" value={workspace.container_pod} />
              )}
              <DetailItem
                label="Created"
                value={formatDate(workspace.created_at)}
              />
              <DetailItem
                label="Updated"
                value={formatRelativeTime(workspace.updated_at)}
              />
              <DetailItem label="Owner ID" value={workspace.owner_id} />
            </dl>
          </div>

          {isDeleted && (
            <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-400">
              This workspace has been deleted.
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
