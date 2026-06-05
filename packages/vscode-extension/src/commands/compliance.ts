import * as vscode from "vscode";
import { runCommand } from "../services/forge-cli";
import { CompliancePanel } from "../panels/compliance";

/**
 * `Forge: Compliance Status` command.
 *
 * Runs `forge compliance status --output json` to fetch the
 * current compliance posture, then opens (or reveals) the
 * compliance dashboard webview panel.
 */
export async function forgeCompliance(): Promise<void> {
  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: "Fetching compliance status…",
      cancellable: false,
    },
    async () => {
      try {
        const output = await runCommand([
          "compliance",
          "status",
          "--output",
          "json",
        ]);

        let data: Record<string, unknown>;
        try {
          data = JSON.parse(output) as Record<string, unknown>;
        } catch {
          // The CLI might not support --output json yet; fall back
          // to a minimal status object.
          data = {
            appName: "unknown",
            environment: "dev",
            totalControls: 0,
            implemented: 0,
            partial: 0,
            planned: 0,
            notApplicable: 0,
          };
        }

        CompliancePanel.render(vscode.window.createWebviewPanel, data);
      } catch (error) {
        // If CLI isn't available, show a friendly info panel with defaults
        CompliancePanel.render(vscode.window.createWebviewPanel, {
          appName: "unknown",
          environment: "dev",
          totalControls: 0,
          implemented: 0,
          partial: 0,
          planned: 0,
          notApplicable: 0,
          error: (error as Error).message,
        });
      }
    },
  );
}
