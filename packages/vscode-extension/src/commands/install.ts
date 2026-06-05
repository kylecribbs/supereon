import * as vscode from "vscode";
import { runCommand } from "../services/forge-cli";

/**
 * `Forge: Install Library` command.
 *
 * Prompts for a package name and calls `forge install <package>`.
 * Displays the approval status in the result notification.
 */
export async function forgeInstall(): Promise<void> {
  const pkg = await vscode.window.showInputBox({
    prompt: "Package name to install",
    placeHolder: "e.g. lodash, requests",
    validateInput: (value: string) =>
      value.trim().length > 0 ? null : "Package name is required",
  });
  if (!pkg) return;

  const version = await vscode.window.showInputBox({
    prompt: `Version for "${pkg}" (optional)`,
    placeHolder: "e.g. 4.17.21",
  });

  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `Installing ${pkg}…`,
      cancellable: false,
    },
    async () => {
      try {
        const args = ["install", pkg.trim()];
        if (version?.trim()) {
          args.push("--version", version.trim());
        }
        const output = await runCommand(args);

        // The CLI prints different messages for approved vs. approval-requested
        const lower = output.toLowerCase();
        if (lower.includes("installed") || lower.includes("registered")) {
          vscode.window.showInformationMessage(
            `✅ "${pkg}" installed and registered`,
          );
        } else if (lower.includes("approval")) {
          vscode.window.showWarningMessage(
            `📋 "${pkg}" requires approval — request has been submitted`,
          );
        } else {
          vscode.window.showInformationMessage(output);
        }
      } catch (error) {
        vscode.window.showErrorMessage(
          `Install failed: ${(error as Error).message}`,
        );
      }
    },
  );
}
