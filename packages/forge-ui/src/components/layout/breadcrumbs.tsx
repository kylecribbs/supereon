"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Home } from "lucide-react";

interface BreadcrumbItem {
  label: string;
  href: string;
  isCurrent: boolean;
}

export function Breadcrumbs() {
  const pathname = usePathname();

  const items = React.useMemo(() => {
    if (pathname === "/") return [];

    const segments = pathname.split("/").filter(Boolean);
    const crumbs: BreadcrumbItem[] = [];

    // Map route segments to readable labels
    const labelMap: Record<string, string> = {
      workspaces: "Workspaces",
      chat: "Chat",
      code: "Code",
      terminal: "Terminal",
      pipeline: "Pipeline",
      compliance: "Compliance",
      models: "Models",
      secrets: "Secrets",
      settings: "Settings",
      admin: "Admin",
      new: "New",
      sessions: "Sessions",
      memory: "Memory Bank",
      preview: "Preview",
      deploy: "Deploy",
      ide: "IDE",
    };

    let currentPath = "";
    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i]!;
      currentPath += `/${segment}`;
      const isCurrent = i === segments.length - 1;

      // Use mapped label if available, otherwise capitalize the segment
      const label = labelMap[segment] ?? segment.charAt(0).toUpperCase() + segment.slice(1);

      crumbs.push({
        label,
        href: currentPath,
        isCurrent,
      });
    }

    return crumbs;
  }, [pathname]);

  if (items.length === 0) return null;

  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-sm">
      <Link
        href="/"
        className="flex items-center text-muted-foreground hover:text-foreground transition-colors"
      >
        <Home className="h-3.5 w-3.5" />
      </Link>
      {items.map((item) => (
        <React.Fragment key={item.href}>
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/50" />
          {item.isCurrent ? (
            <span className="font-medium text-foreground truncate max-w-[200px]">
              {item.label}
            </span>
          ) : (
            <Link
              href={item.href}
              className="text-muted-foreground hover:text-foreground transition-colors truncate max-w-[150px]"
            >
              {item.label}
            </Link>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}
