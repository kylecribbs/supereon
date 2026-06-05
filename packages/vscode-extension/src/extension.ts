import * as vscode from "vscode";

import { forgeInit } from "./commands/init";
import { forgeBuild } from "./commands/build";
import { forgeDeploy } from "./commands/deploy";
import { forgeInstall } from "./commands/install";
import { forgeCompliance } from "./commands/compliance";

import { ForgeYamlHoverProvider } from "./providers/forge-yaml";
import { ForgeStatusBar } from "./providers/status-bar";
import { ForgeTreeDataProvider } from "./providers/tree-view";

let statusBar: ForgeStatusBar | undefined;

/**
 * Activate the SecureAI Forge VS Code extension.
 *
 * Registers all commands, tree views, hover providers, and the
 * status bar item. Called once by VS Code on first activation.
 *
 * @param context - The extension context provided by VS Code.
 */
export function activate(context: vscode.ExtensionContext): void {
  // ── Commands ──────────────────────────────────────────────────

  context.subscriptions.push(
    vscode.commands.registerCommand("forge.init", forgeInit),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("forge.build", forgeBuild),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("forge.deploy", forgeDeploy),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("forge.install", forgeInstall),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("forge.compliance", forgeCompliance),
  );

  // ── Hover Provider for forge.yaml ────────────────────────────

  context.subscriptions.push(
    vscode.languages.registerHoverProvider(
      { pattern: "**/forge.yaml" },
      new ForgeYamlHoverProvider(),
    ),
  );

  // ── Tree Data Providers ──────────────────────────────────────

  const modelsProvider = new ForgeTreeDataProvider("models");
  const secretsProvider = new ForgeTreeDataProvider("secrets");
  const deploymentsProvider = new ForgeTreeDataProvider("deployments");

  vscode.window.registerTreeDataProvider(
    "forge.views.models",
    modelsProvider,
  );
  vscode.window.registerTreeDataProvider(
    "forge.views.secrets",
    secretsProvider,
  );
  vscode.window.registerTreeDataProvider(
    "forge.views.deployments",
    deploymentsProvider,
  );

  // Refresh tree views when the active editor changes
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor(() => {
      modelsProvider.refresh();
      secretsProvider.refresh();
      deploymentsProvider.refresh();
    }),
  );

  // ── Status Bar ───────────────────────────────────────────────

  statusBar = new ForgeStatusBar();
  context.subscriptions.push(statusBar);

  // ── Workspace Change → Refresh ───────────────────────────────

  context.subscriptions.push(
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      modelsProvider.refresh();
      secretsProvider.refresh();
      deploymentsProvider.refresh();
      statusBar?.update();
    }),
  );
}

/**
 * Called once by VS Code when the extension is deactivated.
 */
export function deactivate(): void {
  statusBar?.dispose();
}
