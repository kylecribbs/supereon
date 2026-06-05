"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Shield,
  LayoutDashboard,
  FolderKanban,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Users,
  Code,
  Terminal,
  GitBranch,
  Activity,
  CheckCircle2,
  BookOpen,
  Eye,
  Server,
  Kanban,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";

// Global navigation
const globalNavItems = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/workspaces", label: "Workspaces", icon: FolderKanban },
  { href: "/admin", label: "Admin", icon: Shield },
  { href: "/admin/clusters", label: "Infrastructure", icon: Server },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

// Workspace-specific navigation — main items
const workspaceNavItems = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/chat", label: "Chat", icon: MessageSquare },
  { href: "/board", label: "Scrum Board", icon: Kanban },
  { href: "/ide", label: "Code", icon: Code },
  { href: "/terminal", label: "Terminal", icon: Terminal },
  { href: "/preview", label: "Preview", icon: Eye },
  { href: "/pipeline", label: "Pipeline", icon: Activity },
  { href: "/git", label: "Git", icon: GitBranch },
  { href: "/compliance", label: "Compliance", icon: CheckCircle2 },
  { href: "/memory", label: "Memory Bank", icon: BookOpen },
] as const;

// Workspace-specific navigation — bottom section (admin/settings)
const workspaceNavBottomItems = [
  { href: "/members", label: "Members", icon: Users },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

interface SidebarProps {
  user: SessionUser;
}

export function Sidebar({ user }: SidebarProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = React.useState(false);

  // Detect if we're inside a workspace
  const workspaceMatch = pathname.match(/^\/workspaces\/([^/]+)/);
  const workspaceId = workspaceMatch?.[1];
  const isInWorkspace = !!workspaceId && !pathname.endsWith("/workspaces/new");
  const workspaceBasePath = workspaceId ? `/workspaces/${workspaceId}` : null;

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  };

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  };

  return (
    <aside
      className={cn(
        "flex flex-col border-r border-border bg-sidebar-background transition-all duration-300",
        collapsed ? "w-16" : "w-64",
      )}
    >
      {/* Logo */}
      <div className="flex h-14 items-center gap-2 border-b border-border px-4">
        <Shield className="h-6 w-6 shrink-0 text-primary" />
        {!collapsed && (
          <span className="text-base font-bold text-sidebar-foreground">
            SecureAI Forge
          </span>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 p-2">
        {isInWorkspace && workspaceBasePath ? (
          // Workspace-specific navigation
          <>
            <Link
              href="/workspaces"
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground mb-3",
                collapsed && "justify-center px-2",
              )}
            >
              <ChevronLeft className="h-4 w-4 shrink-0" />
              {!collapsed && <span>All Workspaces</span>}
            </Link>
            {collapsed && (
              <div className="mb-3 flex justify-center">
                <Link href="/workspaces">
                  <FolderKanban className="h-4 w-4 text-muted-foreground" />
                </Link>
              </div>
            )}
            {workspaceNavItems.map((item) => {
              const fullHref = `${workspaceBasePath}${item.href}`;
              const active = pathname === fullHref || pathname.startsWith(fullHref + "/");
              return (
                <Link
                  key={item.href}
                  href={fullHref}
                  className={cn(
                    "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-sidebar-accent text-sidebar-accent-foreground"
                      : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                    collapsed && "justify-center px-2",
                  )}
                >
                  <item.icon className="h-5 w-5 shrink-0" />
                  {!collapsed && <span>{item.label}</span>}
                </Link>
              );
            })}

            {/* Bottom section separator */}
            <div className="my-2 border-t border-border" />

            {workspaceNavBottomItems.map((item) => {
              const fullHref = `${workspaceBasePath}${item.href}`;
              const active = pathname === fullHref || pathname.startsWith(fullHref + "/");
              return (
                <Link
                  key={item.href}
                  href={fullHref}
                  className={cn(
                    "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-sidebar-accent text-sidebar-accent-foreground"
                      : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                    collapsed && "justify-center px-2",
                  )}
                >
                  <item.icon className="h-5 w-5 shrink-0" />
                  {!collapsed && <span>{item.label}</span>}
                </Link>
              );
            })}
          </>
        ) : (
          // Global navigation
          <>
            {globalNavItems.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-sidebar-accent text-sidebar-accent-foreground"
                      : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                    collapsed && "justify-center px-2",
                  )}
                >
                  <item.icon className="h-5 w-5 shrink-0" />
                  {!collapsed && <span>{item.label}</span>}
                </Link>
              );
            })}
          </>
        )}
      </nav>

      {/* Collapse toggle */}
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="mx-2 mb-2 flex items-center justify-center rounded-md p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      >
        {collapsed ? (
          <ChevronRight className="h-4 w-4" />
        ) : (
          <ChevronLeft className="h-4 w-4" />
        )}
      </button>

      {/* User info */}
      <div className="border-t border-border p-4">
        {collapsed ? (
          <div className="flex justify-center">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
              {user.name.charAt(0).toUpperCase()}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
                {user.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-sidebar-foreground">
                  {user.name}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {user.email}
                </p>
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start text-muted-foreground"
              onClick={handleLogout}
            >
              <LogOut className="mr-2 h-4 w-4" />
              Log out
            </Button>
          </div>
        )}
      </div>
    </aside>
  );
}
