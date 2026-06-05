import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/lib/db";

/**
 * Proxy to the workspace container's dev server for live preview.
 * Proxies requests to the workspace agent on port 3000 (or configured port).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return proxyPreview(request, params);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return proxyPreview(request, params);
}

async function proxyPreview(
  request: NextRequest,
  params: Promise<{ id: string }>,
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: workspaceId } = await params;

  const workspace = await queryOne<{
    id: string;
    agent_url: string | null;
    status: string;
  }>(
    "SELECT id, agent_url, status FROM forge_ui.workspaces WHERE id = $1",
    [workspaceId],
  );

  if (!workspace || workspace.status !== "running") {
    return NextResponse.json(
      { error: "Workspace not available", status: workspace?.status },
      { status: 503 },
    );
  }

  if (!workspace.agent_url) {
    return NextResponse.json(
      { error: "No preview URL available" },
      { status: 503 },
    );
  }

  // Proxy to workspace dev server
  const url = new URL(request.url);
  const prefix = `/api/workspaces/${workspaceId}/preview`;
  const targetPath = url.pathname.slice(prefix.length) || "/";
  const search = url.search;
  const targetUrl = `${workspace.agent_url}${targetPath}${search}`;

  try {
    const headers = new Headers(request.headers);
    headers.delete("host");
    headers.delete("content-length");
    headers.delete("cookie");

    const fetchInit: RequestInit = {
      method: request.method,
      headers,
      body: ["GET", "HEAD"].includes(request.method) ? undefined : request.body,
      // @ts-expect-error
      duplex: request.body ? "half" : undefined,
    };

    const response = await fetch(targetUrl, fetchInit);

    const responseHeaders = new Headers();
    for (const [key, value] of response.headers.entries()) {
      if (
        !["connection", "keep-alive", "transfer-encoding", "content-encoding"].includes(
          key.toLowerCase(),
        )
      ) {
        responseHeaders.set(key, value);
      }
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    });
  } catch (err) {
    console.error(`[preview] Proxy error:`, err);
    return NextResponse.json(
      { error: "Preview unavailable" },
      { status: 502 },
    );
  }
}
