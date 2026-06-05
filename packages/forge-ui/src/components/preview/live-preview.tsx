"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import {
  RefreshCw,
  ExternalLink,
  Monitor,
  Tablet,
  Smartphone,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";

type DeviceMode = "desktop" | "tablet" | "mobile";

const deviceSizes: Record<DeviceMode, { width: string; label: string }> = {
  desktop: { width: "100%", label: "Desktop" },
  tablet: { width: "768px", label: "Tablet" },
  mobile: { width: "375px", label: "Mobile" },
};

interface LivePreviewProps {
  workspaceId: string;
  previewUrl?: string;
}

export function LivePreview({ workspaceId, previewUrl }: LivePreviewProps) {
  const [device, setDevice] = useState<DeviceMode>("desktop");
  const [loading, setLoading] = useState(true);
  const [url, setUrl] = useState(previewUrl ?? "");
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const proxyUrl = previewUrl ?? `/api/workspaces/${workspaceId}/preview`;

  useEffect(() => {
    setUrl(proxyUrl);
  }, [proxyUrl]);

  const handleRefresh = useCallback(() => {
    setLoading(true);
    if (iframeRef.current) {
      iframeRef.current.src = url;
    }
  }, [url]);

  const handleOpenExternal = useCallback(() => {
    window.open(url, "_blank");
  }, [url]);

  return (
    <div className="flex h-full flex-col">
      {/* Toolbar */}
      <div className="flex items-center gap-2 border-b border-border bg-card px-3 py-2">
        {/* URL bar */}
        <div className="flex-1 flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1">
          <span className="text-xs text-muted-foreground">🔒</span>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                setLoading(true);
                if (iframeRef.current) iframeRef.current.src = url;
              }
            }}
            className="flex-1 bg-transparent text-xs text-foreground outline-none"
            placeholder="Enter preview URL..."
          />
        </div>

        {/* Device toggle */}
        <div className="flex items-center gap-0.5 rounded-md border border-border bg-background p-0.5">
          {([["desktop", Monitor], ["tablet", Tablet], ["mobile", Smartphone]] as const).map(
            ([mode, Icon]) => (
              <button
                key={mode}
                onClick={() => setDevice(mode)}
                className={cn(
                  "rounded p-1.5 transition-colors",
                  device === mode
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
                title={deviceSizes[mode].label}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            ),
          )}
        </div>

        {/* Actions */}
        <button
          onClick={handleRefresh}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
          title="Refresh preview"
        >
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
        </button>
        <button
          onClick={handleOpenExternal}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
          title="Open in new tab"
        >
          <ExternalLink className="h-4 w-4" />
        </button>
      </div>

      {/* Preview frame */}
      <div className="flex-1 flex items-start justify-center overflow-auto bg-muted/30 p-4">
        <div
          className={cn(
            "h-full overflow-hidden rounded-lg border border-border bg-white shadow-lg transition-all",
            device === "desktop" && "w-full",
            device === "tablet" && "w-[768px] max-w-full",
            device === "mobile" && "w-[375px] max-w-full",
          )}
        >
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center bg-background/80">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}
          <iframe
            ref={iframeRef}
            src={url}
            className="h-full w-full border-0"
            onLoad={() => setLoading(false)}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            title="Live Preview"
          />
        </div>
      </div>
    </div>
  );
}
