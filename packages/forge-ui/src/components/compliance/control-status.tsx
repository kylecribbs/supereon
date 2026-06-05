"use client";

import { cn } from "@/lib/utils";
import type { ComplianceControl } from "@/types";

interface ControlStatusProps {
  control: ComplianceControl;
}

const statusConfig = {
  implemented: {
    label: "Implemented",
    classes:
      "bg-green-500/20 text-green-400 border-green-500/30",
  },
  partial: {
    label: "Partial",
    classes:
      "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  },
  planned: {
    label: "Planned",
    classes: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  },
  not_implemented: {
    label: "Not Implemented",
    classes: "bg-red-500/20 text-red-400 border-red-500/30",
  },
};

export function ControlStatusRow({ control }: ControlStatusProps) {
  const config = statusConfig[control.status] ?? statusConfig.not_implemented;

  return (
    <tr className="border-b border-border transition-colors hover:bg-accent/50">
      <td className="px-4 py-3">
        <span className="font-mono text-xs font-medium text-foreground">
          {control.id}
        </span>
      </td>
      <td className="px-4 py-3">
        <span className="text-sm text-muted-foreground">
          {control.family}
        </span>
      </td>
      <td className="px-4 py-3">
        <div>
          <p className="text-sm font-medium text-foreground">
            {control.title}
          </p>
          {control.description && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {control.description}
            </p>
          )}
        </div>
      </td>
      <td className="px-4 py-3">
        <span
          className={cn(
            "inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium",
            config.classes,
          )}
        >
          {config.label}
        </span>
      </td>
      <td className="px-4 py-3">
        {control.implementation ? (
          <span className="text-xs text-muted-foreground">
            {control.implementation}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground/50 italic">
            Not started
          </span>
        )}
      </td>
      <td className="px-4 py-3">
        {control.last_assessed ? (
          <span className="text-xs text-muted-foreground">
            {new Date(control.last_assessed).toLocaleDateString()}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground/50 italic">
            Never
          </span>
        )}
      </td>
    </tr>
  );
}
