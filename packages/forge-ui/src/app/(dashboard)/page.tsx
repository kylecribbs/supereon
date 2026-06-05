import { getCurrentUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { query } from "@/lib/db";
import { formatDate } from "@/lib/utils";
import {
  Plus,
  Activity,
  CheckCircle2,
  XCircle,
  Clock,
  Circle,
  FolderKanban,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import type { Workspace, WorkspaceActivity } from "@/types";

const statusConfig: Record<
  string,
  { label: string; icon: React.ComponentType<{ className?: string }>; className: string }
> = {
  running: {
    label: "Running",
    icon: CheckCircle2,
    className: "text-chart-2 border-chart-2/30",
  },
  stopped: {
    label: "Stopped",
    icon: Clock,
    className: "text-chart-3 border-chart-3/30",
  },
  error: {
    label: "Error",
    icon: XCircle,
    className: "text-chart-5 border-chart-5/30",
  },
  creating: {
    label: "Creating",
    icon: Circle,
    className: "text-chart-1 border-chart-1/30",
  },
};

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const workspaces = await query<Workspace>(
    `SELECT * FROM forge_ui.workspaces WHERE owner_id = $1 OR id IN (SELECT workspace_id FROM forge_ui.workspace_members WHERE user_id = $1) ORDER BY updated_at DESC`,
    [user.id],
  );

  const workspaceIds = workspaces.map((w) => w.id);
  let recentActivity: WorkspaceActivity[] = [];
  if (workspaceIds.length > 0) {
    recentActivity = await query<WorkspaceActivity>(
      `SELECT * FROM forge_ui.workspace_activity WHERE workspace_id = ANY($1) ORDER BY created_at DESC LIMIT 10`,
      [workspaceIds],
    );
  }

  const activeWorkspaces = workspaces.filter((w) => w.status === "running");
  const deployedCount = recentActivity.filter(
    (a) => a.action === "deployed",
  ).length;

  return (
    <div className="space-y-8">
      {/* Welcome header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            Welcome back, {user.name}
          </h1>
          <p className="text-sm text-muted-foreground">
            Here&apos;s what&apos;s happening with your workspaces.
          </p>
        </div>
        <Button asChild>
          <Link href="/workspaces/new">
            <Plus className="mr-2 h-4 w-4" />
            Create Workspace
          </Link>
        </Button>
      </div>

      {/* Stats row */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Workspaces
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold text-foreground">
              {workspaces.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Active Workspaces
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold text-chart-2">
              {activeWorkspaces.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Recent Deployments
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold text-chart-1">
              {deployedCount}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Workspace cards or empty state */}
      {workspaces.length === 0 ? (
        <Card className="py-12">
          <CardContent className="flex flex-col items-center justify-center text-center">
            <FolderKanban className="h-12 w-12 text-muted-foreground" />
            <h3 className="mt-4 text-lg font-semibold text-foreground">
              No workspaces yet
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Create your first workspace to get started building with AI.
            </p>
            <Button className="mt-6" asChild>
              <Link href="/workspaces/new">
                <Plus className="mr-2 h-4 w-4" />
                Create your first workspace
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Workspace cards grid */}
          <div>
            <h2 className="mb-4 text-lg font-semibold text-foreground">
              Your Workspaces
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {workspaces.map((workspace) => {
                const status = statusConfig[workspace.status] ?? {
                  label: workspace.status,
                  icon: Circle,
                  className: "text-muted-foreground border-border",
                };
                const StatusIcon = status.icon;
                return (
                  <Link
                    key={workspace.id}
                    href={`/workspaces/${workspace.id}`}
                  >
                    <Card className="transition-colors hover:bg-accent/50">
                      <CardHeader>
                        <div className="flex items-start justify-between">
                          <CardTitle className="text-base">
                            {workspace.name}
                          </CardTitle>
                          <Badge variant="outline" className={status.className}>
                            <StatusIcon className="mr-1 h-3 w-3" />
                            {status.label}
                          </Badge>
                        </div>
                        {workspace.description && (
                          <CardDescription className="line-clamp-2">
                            {workspace.description}
                          </CardDescription>
                        )}
                      </CardHeader>
                      <CardContent className="text-xs text-muted-foreground">
                        {workspace.template && (
                          <span className="mr-4">
                            Template: {workspace.template}
                          </span>
                        )}
                        Created {formatDate(workspace.created_at)}
                      </CardContent>
                    </Card>
                  </Link>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* Recent activity */}
      {recentActivity.length > 0 && (
        <div>
          <h2 className="mb-4 text-lg font-semibold text-foreground">
            Recent Activity
          </h2>
          <Card>
            <CardContent className="p-0">
              <div className="divide-y divide-border">
                {recentActivity.map((activity) => (
                  <div
                    key={activity.id}
                    className="flex items-center gap-3 px-6 py-3"
                  >
                    <Activity className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-foreground">
                        <span className="font-medium capitalize">
                          {activity.action}
                        </span>
                        {activity.details?.message != null
                          ? ` — ${String(activity.details.message)}`
                          : null}
                      </p>
                    </div>
                    <time className="shrink-0 text-xs text-muted-foreground">
                      {formatDate(activity.created_at)}
                    </time>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
