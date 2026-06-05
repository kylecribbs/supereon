import * as vscode from "vscode";

/**
 * Status bar item that shows the current Forge app name and environment.
 *
 * Clicking the status bar item opens the compliance dashboard.
 */
export class ForgeStatusBar implements vscode.Disposable {
  private readonly item: vscode.StatusBarItem;

  constructor() {
    this.item = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Left,
      100,
    );
    this.item.command = "forge.compliance";
    this.item.tooltip = "Click to open compliance dashboard";
    this.item.text = "$(cloud) Forge";
    this.item.backgroundColor = undefined;

    this.update();
    this.item.show();
  }

  /**
   * Update the status bar text based on the current workspace.
   *
   * Reads the forge.yaml in the workspace root (if available) to
   * extract the app name and environment.
   */
  async update(): Promise<void> {
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0];
    if (!workspaceRoot) {
      this.item.text = "$(cloud) Forge";
      return;
    }

    try {
      const forgeYamlUri = vscode.Uri.joinPath(
        workspaceRoot.uri,
        "forge.yaml",
      );
      const doc = await vscode.workspace.openTextDocument(forgeYamlUri);
      const text = doc.getText();

      const nameMatch = text.match(/^\s*name:\s*(.+)$/m);
      const envMatch = text.match(/^\s*environment:\s*(.+)$/m);

      const appName = nameMatch?.[1]?.trim() ?? "unknown";
      const env = envMatch?.[1]?.trim() ?? "dev";

      this.item.text = `$(cloud) ${appName} [${env}]`;
      this.item.tooltip = `Forge: ${appName} (${env}) — click for compliance`;
    } catch {
      // No forge.yaml found, show default
      this.item.text = "$(cloud) Forge";
      this.item.tooltip = "Click to open compliance dashboard";
    }
  }

  /**
   * Dispose of the status bar item.
   */
  dispose(): void {
    this.item.dispose();
  }
}
