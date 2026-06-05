import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { query, queryOne } from "@/lib/db";
import { Badge } from "@/components/ui/badge";

interface CountResult {
  count: string;
}

async function getAdminDashboard() {
  const h = await headers();
  const userId = h.get("x-user-id") ?? "";

  if (!userId) redirect("/login");

  // Check actual DB role (JWT may be stale)
  const user = await queryOne<{ role: string }>(
    "SELECT role FROM forge_ui.users WHERE id = $1",
    [userId],
  );
  if (user?.role !== "admin") redirect("/");

  const [totalResult, runningResult, stoppedResult, creatingResult, providersResult, usersResult, clusterResult, clusterHealthResult] =
    await Promise.all([
      query<CountResult>("SELECT COUNT(*)::text as count FROM forge_ui.workspaces"),
      query<CountResult>("SELECT COUNT(*)::text as count FROM forge_ui.workspaces WHERE status = 'running'"),
      query<CountResult>("SELECT COUNT(*)::text as count FROM forge_ui.workspaces WHERE status = 'stopped'"),
      query<CountResult>("SELECT COUNT(*)::text as count FROM forge_ui.workspaces WHERE status = 'creating'"),
      query<CountResult>("SELECT COUNT(*)::text as count FROM forge_ui.ai_providers"),
      query<CountResult>("SELECT COUNT(*)::text as count FROM forge_ui.users"),
      query<CountResult>("SELECT COUNT(*)::text as count FROM forge_ui.cluster_registries"),
      queryOne<{ health_status: string }>("SELECT health_status FROM forge_ui.cluster_registries WHERE slug = 'local'"),
    ]);

  return {
    total: totalResult[0]?.count ?? "0",
    running: runningResult[0]?.count ?? "0",
    stopped: stoppedResult[0]?.count ?? "0",
    creating: creatingResult[0]?.count ?? "0",
    providerCount: providersResult[0]?.count ?? "0",
    userCount: usersResult[0]?.count ?? "0",
    clusterCount: clusterResult[0]?.count ?? "0",
    localClusterHealth: clusterHealthResult?.health_status ?? "unknown",
  };
}

export default async function AdminPage() {
  const data = await getAdminDashboard();

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Platform Administration</h1>
        <p className="text-muted-foreground mt-1">
          Manage the SecureAI Forge platform
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {/* System Health */}
        <div className="rounded-lg border border-border bg-card p-6">
          <h2 className="text-lg font-semibold mb-4">System Health</h2>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">PostgreSQL</span>
              <span className="flex items-center gap-1.5 text-sm text-green-400">
                <span className="h-2 w-2 rounded-full bg-green-400" />
                Connected
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Model Proxy</span>
              {parseInt(data.providerCount) > 0 ? (
                <span className="flex items-center gap-1.5 text-sm text-green-400">
                  <span className="h-2 w-2 rounded-full bg-green-400" />
                  Configured
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-sm text-yellow-400">
                  <span className="h-2 w-2 rounded-full bg-yellow-400" />
                  Not configured
                </span>
              )}
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Gateway API</span>
              <span className="flex items-center gap-1.5 text-sm text-green-400">
                <span className="h-2 w-2 rounded-full bg-green-400" />
                Running
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">K8s Cluster</span>
              <span className={`flex items-center gap-1.5 text-sm ${
                data.localClusterHealth === "healthy" ? "text-green-400" :
                data.localClusterHealth === "degraded" ? "text-yellow-400" :
                data.localClusterHealth === "unhealthy" ? "text-red-400" :
                "text-gray-400"
              }`}>
                <span className={`h-2 w-2 rounded-full ${
                  data.localClusterHealth === "healthy" ? "bg-green-400" :
                  data.localClusterHealth === "degraded" ? "bg-yellow-400" :
                  data.localClusterHealth === "unhealthy" ? "bg-red-400" :
                  "bg-gray-400"
                }`} />
                {data.localClusterHealth === "healthy" ? "Healthy" :
                 data.localClusterHealth === "degraded" ? "Degraded" :
                 data.localClusterHealth === "unhealthy" ? "Unhealthy" :
                 "Not configured"}
              </span>
            </div>
          </div>
        </div>

        {/* Workspaces Overview */}
        <div className="rounded-lg border border-border bg-card p-6">
          <h2 className="text-lg font-semibold mb-4">Workspaces</h2>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Total</span>
              <span className="text-sm font-medium">{data.total}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Running</span>
              <span className="text-sm font-medium">{data.running}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Stopped</span>
              <span className="text-sm font-medium">{data.stopped}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Creating</span>
              <span className="text-sm font-medium">{data.creating}</span>
            </div>
          </div>
        </div>

        {/* Configuration */}
        <div className="rounded-lg border border-border bg-card p-6">
          <h2 className="text-lg font-semibold mb-4">Configuration</h2>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Environment</span>
              <span className="text-sm font-medium">
                {process.env.NODE_ENV ?? "development"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Auth Mode</span>
              <span className="text-sm font-medium">JWT + Optional OIDC</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Version</span>
              <span className="text-sm font-medium">0.2.7</span>
            </div>
          </div>
        </div>

        {/* User Management */}
        <div className="rounded-lg border border-border bg-card p-6">
          <h2 className="text-lg font-semibold mb-4">User Management</h2>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Total Users</span>
              <Badge variant="secondary">{data.userCount}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Manage user accounts, roles, and permissions.
            </p>
            <Link
              href="/admin/users"
              className="inline-flex items-center text-sm font-medium text-primary hover:underline"
            >
              Manage Users &rarr;
            </Link>
          </div>
        </div>

        {/* Infrastructure */}
        <div className="rounded-lg border border-border bg-card p-6">
          <h2 className="text-lg font-semibold mb-4">Infrastructure</h2>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">K8s Clusters</span>
              <Badge variant="secondary">{data.clusterCount} registered</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Register Kubernetes clusters, configure credentials, tags, and access control.
              The local cluster is auto-configured on deployment.
            </p>
            <Link
              href="/admin/clusters"
              className="inline-flex items-center text-sm font-medium text-primary hover:underline"
            >
              Manage Clusters &rarr;
            </Link>
          </div>
        </div>

        {/* Agent Platform */}
        <div className="rounded-lg border border-border bg-card p-6">
          <h2 className="text-lg font-semibold mb-4">Agent Platform</h2>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Configure AI agents, define skills, manage tool assignments, and
              set up sub-agent hierarchies for the agentic chat system.
            </p>
            <Link
              href="/admin/agents"
              className="inline-flex items-center text-sm font-medium text-primary hover:underline"
            >
              Manage Agents &amp; Skills &rarr;
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
