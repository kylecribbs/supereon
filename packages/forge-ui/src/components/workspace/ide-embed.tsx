"use client";

import { useState, useEffect, useCallback } from "react";
import { Code, Loader2, AlertCircle, CheckCircle2, RefreshCw } from "lucide-react";

interface IDEEmbedProps {
  workspaceId: string;
}

type StatusState = "loading" | "running" | "stopped" | "creating" | "error" | "unavailable";

export function IDEEmbed({ workspaceId }: IDEEmbedProps) {
  const [status, setStatus] = useState<StatusState>("loading");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [iframeKey, setIframeKey] = useState(0);
  const [iframeError, setIframeError] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);

  const retryIframe = useCallback(() => {
    setIframeError(false);
    setIframeLoaded(false);
    setIframeKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function fetchStatus() {
      try {
        const res = await fetch(`/api/workspaces/${workspaceId}/status`);
        if (!res.ok) {
          if (res.status === 404) {
            setStatus("unavailable");
            return;
          }
          throw new Error(`Status check failed (${res.status})`);
        }
        const json = await res.json();
        if (!cancelled) {
          const data = json.data ?? json;
          const wsStatus: string = data.status ?? data.k8s_status ?? "unknown";
          if (wsStatus === "running") {
            setStatus("running");
          } else if (wsStatus === "creating" || wsStatus === "provisioning")
            setStatus("creating");
          else if (wsStatus === "stopped" || wsStatus === "stopping")
            setStatus("stopped");
          else if (wsStatus === "error" || wsStatus === "failed")
            setStatus("error");
          else setStatus("stopped");
        }
      } catch (err) {
        if (!cancelled) {
          setStatus("error");
          setErrorMsg(
            err instanceof Error ? err.message : "Failed to check workspace status",
          );
        }
      }
    }

    fetchStatus();
    const interval = setInterval(fetchStatus, 15_000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [workspaceId]);

  // ── Loading state ──
  if (status === "loading") {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Checking workspace status...
          </p>
        </div>
      </div>
    );
  }

  // ── Error / Unavailable ──
  if (status === "error" || status === "unavailable") {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="flex max-w-md flex-col items-center gap-4 rounded-lg border border-border bg-card p-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-500/10">
            <AlertCircle className="h-6 w-6 text-red-400" />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-foreground">
              {status === "unavailable" ? "Workspace Not Found" : "Connection Error"}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {status === "unavailable"
                ? "This workspace does not exist or has been removed."
                : errorMsg ?? "Unable to connect to the workspace. Please try again."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ── Not running ──
  if (status !== "running") {
    const iconMap: Record<string, React.ReactNode> = {
      creating: <Loader2 className="h-6 w-6 animate-spin text-blue-400" />,
      stopped: <Code className="h-6 w-6 text-muted-foreground" />,
    };

    const messages: Record<string, string> = {
      creating:
        "Your workspace is being provisioned. The code editor will be available shortly.",
      stopped:
        "Workspace is not running. Start it to access the code editor.",
    };

    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="flex max-w-md flex-col items-center gap-4 rounded-lg border border-border bg-card p-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-secondary">
            {iconMap[status] ?? <Code className="h-6 w-6 text-muted-foreground" />}
          </div>
          <div>
            <h3 className="text-lg font-semibold text-foreground">
              {status === "creating" ? "Provisioning" : "Workspace Stopped"}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {messages[status] ?? "Workspace is not running."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ── Running: code-server IDE via iframe ──
  const proxyUrl = `/api/workspaces/${workspaceId}/ide?folder=%2Fworkspace`;

  return (
    <div className="flex h-full flex-col">
      {/* Status bar */}
      <div className="flex items-center gap-2 border-b border-border bg-card px-4 py-2">
        <CheckCircle2 className="h-4 w-4 text-green-400" />
        <span className="text-xs font-medium text-green-400">Running</span>
        <span className="text-xs text-muted-foreground">
          code-server — VS Code in browser
        </span>
      </div>

      {/* IDE embed area */}
      {iframeError ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="flex max-w-md flex-col items-center gap-4 rounded-lg border border-border bg-card p-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-500/10">
              <AlertCircle className="h-6 w-6 text-red-400" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-foreground">
                Unable to Load Editor
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Unable to load the code-server IDE. The workspace may still be starting up.
              </p>
            </div>
            <button
              onClick={retryIframe}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              <RefreshCw className="h-4 w-4" />
              Retry
            </button>
          </div>
        </div>
      ) : (
        <div className="relative flex flex-1">
          {!iframeLoaded && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#1e1e1e]">
              <div className="flex flex-col items-center gap-3 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Loading code editor...
                </p>
              </div>
            </div>
          )}
          <iframe
            key={iframeKey}
            src={proxyUrl}
            className="flex-1 w-full border-0"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
            onLoad={() => setIframeLoaded(true)}
            onError={() => setIframeError(true)}
            title="code-server"
          />
        </div>
      )}
    </div>
  );
}
