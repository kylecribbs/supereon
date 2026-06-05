import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { getCurrentUserId, errorResponse } from "@/lib/api-helpers";

/**
 * Proxy route for code-server (VS Code) web UI.
 * Forwards HTTP requests to the code-server service running in the workspace pod.
 * WebSocket connections are handled directly by ws-proxy — this route does NOT
 * proxy WebSocket traffic. The browser connects natively to ws-proxy for IDE and
 * terminal WebSocket communication.
 *
 * Injects a <base> tag into HTML to fix relative URL resolution.
 * Rewrites Location headers and cookie paths to maintain proper routing.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return proxyIDE(request, params);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return proxyIDE(request, params);
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return proxyIDE(request, params);
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return proxyIDE(request, params);
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return proxyIDE(request, params);
}

async function proxyIDE(
  request: NextRequest,
  params: Promise<{ id: string }>,
) {
  const userId = await getCurrentUserId();
  if (!userId) return errorResponse("Unauthorized", 401);

  const { id } = await params;

  // Check workspace access
  const workspace = await queryOne<{
    id: string;
    owner_id: string;
    slug: string;
  }>(
    "SELECT id, owner_id, slug FROM forge_ui.workspaces WHERE id = $1",
    [id],
  );
  if (!workspace) return errorResponse("Workspace not found", 404);
  if (workspace.owner_id !== userId) {
    const member = await queryOne<{ workspace_id: string }>(
      "SELECT workspace_id FROM forge_ui.workspace_members WHERE workspace_id = $1 AND user_id = $2",
      [id, userId],
    );
    if (!member) return errorResponse("Forbidden", 403);
  }

  // Build target URL
  const namespace = `forge-${workspace.slug}`;
  const ideBase = `http://workspace-${workspace.slug}.${namespace}.svc.cluster.local:8080`;

  const url = new URL(request.url);
  const proxyPath = `/api/workspaces/${id}/ide`;
  const targetPath = url.pathname.replace(proxyPath, "") || "/";
  const targetUrl = `${ideBase}${targetPath}${url.search}`;

  try {
    const headers: Record<string, string> = {};
    request.headers.forEach((value, key) => {
      // Skip hop-by-hop headers that shouldn't be forwarded
      const lower = key.toLowerCase();
      if (
        lower !== "host" &&
        lower !== "keep-alive" &&
        lower !== "transfer-encoding" &&
        lower !== "te" &&
        lower !== "trailer" &&
        lower !== "proxy-authorization" &&
        lower !== "proxy-authenticate"
      ) {
        headers[key] = value;
      }
    });

    const body =
      request.method !== "GET" && request.method !== "HEAD"
        ? await request.arrayBuffer()
        : undefined;

    const response = await fetch(targetUrl, {
      method: request.method,
      headers,
      body,
      redirect: "manual",
    });

    // Build response headers
    const responseHeaders: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      const lowerKey = key.toLowerCase();

      // Rewrite Location header to use proxy path
      if (lowerKey === "location") {
        const location = value;
        if (location.startsWith("/")) {
          // Absolute path from code-server root → prefix with proxy path
          responseHeaders[key] = `${proxyPath}${location}`;
        } else if (location.startsWith(ideBase)) {
          // Full URL → replace base
          responseHeaders[key] = location.replace(ideBase, proxyPath);
        } else if (location.startsWith(".")) {
          // Relative path (e.g., "./?folder=/workspace")
          // code-server redirects / → ./?folder=/workspace
          // We need to keep the trailing slash so the browser resolves
          // relative URLs from the correct base directory.
          const relativePath = location.replace(/^\.\//, "");
          responseHeaders[key] = `${proxyPath}/${relativePath}`;
        } else {
          responseHeaders[key] = value;
        }
      } else if (lowerKey === "set-cookie") {
        // Rewrite cookie paths to the proxy path
        responseHeaders[key] = value.replace(
          /Path=\//g,
          `Path=${proxyPath}/`,
        );
      } else if (lowerKey === "content-security-policy") {
        // Strip CSP entirely — code-server generates its own CSP with nonces/hashes
        // that are invalidated by proxying. Since this is behind auth in an iframe,
        // CSP is not needed and causes script loading failures.
        return; // skip this header
      } else if (
        // Skip hop-by-hop headers from the upstream response
        lowerKey !== "transfer-encoding" &&
        lowerKey !== "keep-alive"
      ) {
        responseHeaders[key] = value;
      }
    });

    // Normalize content-type header key
    if (!responseHeaders["content-type"] && responseHeaders["Content-Type"]) {
      responseHeaders["content-type"] = responseHeaders["Content-Type"];
      delete responseHeaders["Content-Type"];
    }

    // For HTML responses, inject <base> tag to fix relative URL resolution.
    // Next.js strips trailing slashes (308 redirect), which breaks relative paths.
    // The <base> tag forces the browser to resolve assets from the correct path.
    const contentType = responseHeaders["content-type"] ?? "";
    const isHtml =
      contentType.includes("text/html") && response.status === 200;

    if (isHtml) {
      let html = await response.text();

      // We decompressed the body (response.text() handles gzip), so strip
      // content-encoding. Otherwise the browser tries to decompress plain text.
      delete responseHeaders["content-encoding"];
      delete responseHeaders["Content-Encoding"];

      // 1. Inject <base> tag for HTML href/src resolution
      const baseTag = `<base href="${proxyPath}/">`;
      html = html.replace("<head>", `<head>\n\t\t${baseTag}`);

      // 2. Inject error-catching overlay so we can see JS errors in the browser
      const errorOverlay = `<script>
(function(){
  var errs=[];
  window.onerror=function(msg,url,line,col,err){
    errs.push(msg+' @ '+line+':'+col);
    updateOverlay();
  };
  window.addEventListener('unhandledrejection',function(e){
    errs.push('Promise: '+(e.reason&&e.reason.message||e.reason));
    updateOverlay();
  });
  function updateOverlay(){
    var el=document.getElementById('__forge_debug');
    if(!el){
      el=document.createElement('div');
      el.id='__forge_debug';
      el.style.cssText='position:fixed;bottom:0;left:0;right:0;max-height:40vh;overflow:auto;background:rgba(0,0,0,0.9);color:#f44;font:12px monospace;z-index:999999;padding:8px;border-top:2px solid red;';
      document.body.appendChild(el);
    }
    el.innerHTML='<b>Forge Debug (JS Errors):</b><br>'+errs.map(function(e){return '- '+e;}).join('<br>');
  }
})();
</script>`;
      html = html.replace("</head>", `${errorOverlay}\n\t</head>`);

      // 3. Configure code-server for proxy mode.
      //    - Set remoteAuthority to keep code-server in remote mode (needed for file system access)
      //    - Set serverBasePath to the proxy path so WebSocket URLs include the proxy prefix
      //    This must happen AFTER the meta tag exists, so we use DOMContentLoaded.
      //    The script modifies the meta tag's data-settings before code-server reads it.
      const workbenchConfig = `<script>
// Configure code-server for proxy mode — must run after meta tag is parsed but before workbench.js reads it
(function(){
  var meta = document.getElementById('vscode-workbench-web-configuration');
  if (meta) {
    try {
      var raw = meta.getAttribute('data-settings').replace(/&quot;/g, '"');
      var settings = JSON.parse(decodeURIComponent(raw));
      // Keep remoteAuthority — needed for extension host / file system access
      // Set serverBasePath to proxy path so WebSocket URLs include the proxy prefix
      settings.serverBasePath = '${proxyPath}';
      meta.setAttribute('data-settings', encodeURIComponent(JSON.stringify(settings).replace(/"/g, '&quot;')));
    } catch(e) { console.error('Forge: failed to configure workbench', e); }
  }
})();
</script>`;
      // Inject workbench config AFTER the meta tag but BEFORE workbench.js
      // The meta tag comes after other head elements, so we inject just before </head>
      // which is after the meta tag but before any module scripts run
      html = html.replace("</head>", `${workbenchConfig}\n\t</head>`);

      return new NextResponse(html, {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
      });
    }

    // For non-HTML responses, buffer the full body instead of streaming.
    // Streaming via response.body truncates large files (workbench.js 16MB → 49KB).
    // Buffering ensures the complete file is served, at the cost of memory.
    //
    // NOTE: response.arrayBuffer() auto-decompresses gzip, so we must strip
    // content-encoding to avoid the browser double-decompressing.
    const bodyBuffer = Buffer.from(await response.arrayBuffer());
    delete responseHeaders["content-encoding"];
    delete responseHeaders["Content-Encoding"];
    responseHeaders["content-length"] = String(bodyBuffer.length);

    return new NextResponse(bodyBuffer, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    });
  } catch (err) {
    console.error("IDE proxy error:", err);
    return errorResponse(
      `IDE proxy error: ${err instanceof Error ? err.message : String(err)}`,
      502,
    );
  }
}
