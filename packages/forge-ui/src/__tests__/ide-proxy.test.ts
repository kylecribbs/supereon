import { describe, it, expect } from "vitest";

/**
 * Simulates the HTML transformation that the IDE proxy route performs.
 * See packages/forge-ui/src/app/api/workspaces/[id]/ide/[[...path]]/route.ts
 *
 * The route intercepts HTML responses from code-server and injects:
 *  1. <base> tag for relative URL resolution
 *  2. Error-catching overlay for JS error debugging
 *  3. Workbench config to set serverBasePath for WebSocket URLs
 *
 * It does NOT inject any bridge scripts (ws-bridge.js, ws-override.js)
 * or override window.WebSocket.
 */
function transformIDEHtml(html: string, proxyPath: string): string {
  let result = html;

  // 1. Inject <base> tag for HTML href/src resolution
  const baseTag = `<base href="${proxyPath}/">`;
  result = result.replace("<head>", `<head>\n\t\t${baseTag}`);

  // 2. Inject error-catching overlay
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
  result = result.replace("</head>", `${errorOverlay}\n\t</head>`);

  // 3. Inject workbench config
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
  result = result.replace("</head>", `${workbenchConfig}\n\t</head>`);

  return result;
}

// Sample HTML that code-server typically returns
const SAMPLE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta id="vscode-workbench-web-configuration" data-settings="%7B%22remoteAuthority%22%3A%22my-workspace%22%2C%22serverBasePath%22%3A%22%22%7D">
  <title>code-server</title>
</head>
<body>
  <div id="root"></div>
  <script src="/static/out/vs/workbench/workbench.js"></script>
</body>
</html>`;

describe("IDE proxy HTML transformation — NO bridge scripts", () => {
  const proxyPath = "/api/workspaces/test-id/ide";
  const transformed = transformIDEHtml(SAMPLE_HTML, proxyPath);

  // ── Bridge script absence ──

  it("does NOT contain <script src=\"/ws-bridge.js\">", () => {
    expect(transformed).not.toContain('/ws-bridge.js');
  });

  it("does NOT contain <script src=\"/ws-override.js\">", () => {
    expect(transformed).not.toContain('/ws-override.js');
  });

  it("does NOT contain window.WebSocket = replacement", () => {
    expect(transformed).not.toContain("window.WebSocket =");
    expect(transformed).not.toContain("window.WebSocket=");
  });

  it("does NOT contain document.baseURI replacement", () => {
    expect(transformed).not.toContain("document.baseURI");
    expect(transformed).not.toContain("baseURI");
  });

  it("does NOT contain bridge-related script tags", () => {
    expect(transformed).not.toContain("ws-bridge");
    expect(transformed).not.toContain("ws-override");
    expect(transformed).not.toContain("wsBridge");
  });

  // ── Expected injection presence ──

  it("DOES inject the <base> tag with correct href", () => {
    expect(transformed).toContain(`<base href="${proxyPath}/">`);
  });

  it("DOES inject the error overlay script", () => {
    expect(transformed).toContain("__forge_debug");
    expect(transformed).toContain("Forge Debug (JS Errors)");
    expect(transformed).toContain("window.onerror");
    expect(transformed).toContain("unhandledrejection");
  });

  it("DOES inject the workbench config script", () => {
    expect(transformed).toContain("vscode-workbench-web-configuration");
    expect(transformed).toContain("serverBasePath");
    expect(transformed).toContain(proxyPath);
  });

  it("injects workbench config with correct serverBasePath", () => {
    // Verify the serverBasePath is set to the proxy path
    expect(transformed).toContain(`settings.serverBasePath = '${proxyPath}'`);
  });

  // ── Original HTML preservation ──

  it("preserves the original HTML structure", () => {
    expect(transformed).toContain("<!DOCTYPE html>");
    expect(transformed).toContain("<div id=\"root\">");
    expect(transformed).toContain("workbench.js");
  });

  it("only injects base tag once", () => {
    const baseTag = `<base href="${proxyPath}/">`;
    const matches = transformed.match(new RegExp(baseTag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"));
    expect(matches).toHaveLength(1);
  });

  it("does not add any other script tags beyond the expected two", () => {
    // Count script tags: the original has 1 (workbench.js), we add 2 (error overlay + workbench config)
    const scriptTagMatches = transformed.match(/<script/g);
    expect(scriptTagMatches).toHaveLength(3);
  });
});

describe("IDE proxy HTML transformation with different proxy paths", () => {
  it("works with a short workspace ID path", () => {
    const result = transformIDEHtml(SAMPLE_HTML, "/api/workspaces/x/ide");
    expect(result).toContain('<base href="/api/workspaces/x/ide/">');
    expect(result).toContain("serverBasePath");
  });

  it("does not inject bridge scripts regardless of proxy path", () => {
    const result = transformIDEHtml(SAMPLE_HTML, "/api/workspaces/any/path/ide");
    expect(result).not.toContain("ws-bridge");
    expect(result).not.toContain("ws-override");
    expect(result).not.toContain("window.WebSocket =");
  });
});

describe("IDE proxy HTML — edge cases", () => {
  it("handles HTML with no <head> tag gracefully by not injecting", () => {
    const html = "<html><body>no head</body></html>";
    const result = transformIDEHtml(html, "/proxy");
    // No <head> to replace, so no injection occurs
    expect(result).not.toContain("__forge_debug");
    expect(result).not.toContain("serverBasePath");
  });

  it("handles empty string", () => {
    const result = transformIDEHtml("", "/proxy");
    expect(result).toBe("");
  });

  it("handles HTML with only <head> tag", () => {
    const html = "<html><head></head><body></body></html>";
    const result = transformIDEHtml(html, "/proxy");
    expect(result).toContain("__forge_debug");
    expect(result).toContain("serverBasePath");
    expect(result).not.toContain("ws-bridge");
  });
});
