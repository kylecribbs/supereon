import * as vscode from "vscode";

/**
 * NIST 800-53 control families shown in the compliance dashboard.
 */
const CONTROL_FAMILIES = [
  { id: "AC", title: "Access Control" },
  { id: "AU", title: "Audit & Accountability" },
  { id: "AT", title: "Awareness & Training" },
  { id: "CM", title: "Configuration Management" },
  { id: "CP", title: "Contingency Planning" },
  { id: "IA", title: "Identification & Authentication" },
  { id: "IR", title: "Incident Response" },
  { id: "MA", title: "Maintenance" },
  { id: "MP", title: "Media Protection" },
  { id: "PS", title: "Personnel Security" },
  { id: "PE", title: "Physical & Environmental" },
  { id: "PL", title: "Planning" },
  { id: "PM", title: "Program Management" },
  { id: "RA", title: "Risk Assessment" },
  { id: "CA", title: "Security Assessment" },
  { id: "SC", title: "System & Communications" },
  { id: "SI", title: "System & Information Integrity" },
  { id: "SA", title: "System & Services Acquisition" },
];

/**
 * Compliance webview panel.
 *
 * Renders a grid of NIST 800-53 control families with color-coded
 * status indicators based on data from `forge compliance status`.
 */
export class CompliancePanel {
  private static panel: vscode.WebviewPanel | undefined;

  /**
   * Render (or reveal) the compliance dashboard webview panel.
   *
   * @param createFn - The `vscode.window.createWebviewPanel` function.
   * @param data - Compliance status data from the forge CLI.
   */
  static render(
    createFn: typeof vscode.window.createWebviewPanel,
    data: Record<string, unknown>,
  ): void {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.Beside);
    } else {
      this.panel = createFn(
        "forge.compliance",
        "Compliance Dashboard",
        vscode.ViewColumn.Beside,
        {
          enableScripts: true,
          retainContextWhenHidden: true,
        },
      );

      this.panel.onDidDispose(() => {
        this.panel = undefined;
      });
    }

    this.panel.webview.html = this.getHtml(data);
  }

  /**
   * Generate the HTML content for the compliance dashboard.
   *
   * @param data - Compliance data from the forge CLI.
   * @returns HTML string with inline CSS/JS.
   */
  private static getHtml(
    data: Record<string, unknown>,
  ): string {
    const appName = String(data.appName ?? "Unknown");
    const environment = String(data.environment ?? "dev");
    const totalControls = Number(data.totalControls ?? 0);
    const implemented = Number(data.implemented ?? 0);
    const partial = Number(data.partial ?? 0);
    const planned = Number(data.planned ?? 0);
    const notApplicable = Number(data.notApplicable ?? 0);
    const errorMsg = data.error ? String(data.error) : null;

    const applicable = totalControls - notApplicable;
    const pctComplete =
      applicable > 0
        ? Math.round(((implemented + partial) / applicable) * 100)
        : 0;

    const familiesHtml = CONTROL_FAMILIES
      .map(
        (f) => `
      <div class="control-card status-planned">
        <div class="control-id">${f.id}</div>
        <div class="control-title">${f.title}</div>
        <div class="control-status">Pending</div>
      </div>`,
      )
      .join("\n");

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
  <title>Forge Compliance Dashboard</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      padding: 16px;
      color: var(--vscode-editor-foreground, #ccc);
      background: var(--vscode-editor-background, #1e1e1e);
    }
    h1 { font-size: 1.4em; margin-bottom: 4px; }
    .subtitle { opacity: 0.7; margin-bottom: 16px; font-size: 0.9em; }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
      gap: 8px;
      margin-bottom: 20px;
    }
    .summary-card {
      background: var(--vscode-editor-inactiveSelectionBackground, #3c3c3c);
      border-radius: 6px;
      padding: 12px;
      text-align: center;
    }
    .summary-card .value { font-size: 1.8em; font-weight: 700; }
    .summary-card .label  { font-size: 0.75em; opacity: 0.7; margin-top: 2px; }
    .pct-bar {
      height: 8px;
      border-radius: 4px;
      background: var(--vscode-editor-inactiveSelectionBackground, #3c3c3c);
      margin: 8px 0 16px;
      overflow: hidden;
    }
    .pct-fill {
      height: 100%;
      border-radius: 4px;
      transition: width 0.4s ease;
    }
    .families-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
      gap: 8px;
    }
    .control-card {
      background: var(--vscode-editor-inactiveSelectionBackground, #3c3c3c);
      border-radius: 6px;
      padding: 10px;
      border-left: 4px solid #888;
      transition: background 0.2s;
    }
    .control-card:hover { background: var(--vscode-list-hoverBackground, #2a2d2e); }
    .control-id { font-weight: 700; font-size: 1em; }
    .control-title { font-size: 0.75em; opacity: 0.7; margin: 2px 0; }
    .control-status { font-size: 0.7em; margin-top: 4px; }
    .status-implemented { border-left-color: #4caf50; }
    .status-implemented .control-status { color: #4caf50; }
    .status-partial { border-left-color: #ff9800; }
    .status-partial .control-status { color: #ff9800; }
    .status-planned { border-left-color: #2196f3; }
    .status-planned .control-status { color: #2196f3; }
    .status-na { border-left-color: #888; }
    .status-na .control-status { color: #888; }
    .error-banner {
      background: var(--vscode-inputValidation-errorBackground, #5a1d1d);
      color: var(--vscode-inputValidation-errorForeground, #f48771);
      border: 1px solid var(--vscode-inputValidation-errorBorder, #be1100);
      border-radius: 6px;
      padding: 10px;
      margin-bottom: 16px;
      font-size: 0.85em;
    }
    .refresh-btn {
      background: var(--vscode-button-background, #0e639c);
      color: var(--vscode-button-foreground, #fff);
      border: none;
      border-radius: 4px;
      padding: 6px 14px;
      cursor: pointer;
      font-size: 0.85em;
      margin-top: 12px;
    }
    .refresh-btn:hover { background: var(--vscode-button-hoverBackground, #1177bb); }
  </style>
</head>
<body>
  <h1>$(shield) Compliance Dashboard</h1>
  <div class="subtitle">${appName} · ${environment}</div>

  ${
    errorMsg
      ? `<div class="error-banner">⚠ ${escapeHtml(errorMsg)}</div>`
      : ""
  }

  <div class="summary-grid">
    <div class="summary-card">
      <div class="value">${totalControls}</div>
      <div class="label">Total Controls</div>
    </div>
    <div class="summary-card">
      <div class="value" style="color:#4caf50">${implemented}</div>
      <div class="label">Implemented</div>
    </div>
    <div class="summary-card">
      <div class="value" style="color:#ff9800">${partial}</div>
      <div class="label">Partial</div>
    </div>
    <div class="summary-card">
      <div class="value" style="color:#2196f3">${planned}</div>
      <div class="label">Planned</div>
    </div>
    <div class="summary-card">
      <div class="value" style="color:#888">${notApplicable}</div>
      <div class="label">N/A</div>
    </div>
  </div>

  <div style="font-size:0.85em;margin-bottom:4px;">
    Overall: <strong>${pctComplete}%</strong> complete
  </div>
  <div class="pct-bar">
    <div class="pct-fill" style="width:${pctComplete}%;background:${
      pctComplete >= 80
        ? "#4caf50"
        : pctComplete >= 50
          ? "#ff9800"
          : "#f44336"
    }"></div>
  </div>

  <h2 style="font-size:1.1em;margin-bottom:8px;">NIST 800-53 Control Families</h2>
  <div class="families-grid">
    ${familiesHtml}
  </div>

  <button class="refresh-btn" id="refreshBtn">⟳ Refresh</button>

  <script>
    (function() {
      document.getElementById("refreshBtn").addEventListener("click", function() {
        document.querySelector(".families-grid").innerHTML =
          '<div style="grid-column:1/-1;text-align:center;padding:20px;opacity:0.6;">Refreshing…</div>';
        // Request the extension to re-fetch compliance data
        window.addEventListener("message", function(event) {
          if (event.data.command === "refresh") {
            // vscode API handles refresh via command
          }
        });
        // Use acquireVsCodeApi if available
        try {
          const vscode = acquireVsCodeApi();
          vscode.postMessage({ command: "refresh" });
        } catch(e) {}
      });
    })();
  </script>
</body>
</html>`;
  }
}

/**
 * Escape HTML special characters.
 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
