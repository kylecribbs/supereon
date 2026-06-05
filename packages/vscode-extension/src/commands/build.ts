import * as vscode from "vscode";
import { runInTerminal } from "../services/forge-cli";

/**
 * `Forge: Build` command.
 *
 * Runs `forge build` in a VS Code terminal so the user can see
 * live output from the Docker build, tag, and scan steps.
 * Shows a progress notification while the terminal starts.
 */
export async function forgeBuild(): Promise<void> {
  const accept = await vscode.window.showInformationMessage(
    "Build the current project?",
    { modal: false },
    "Build",
  );
  if (!accept) return;

  vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: "Starting forge build…",
      cancellable: false,
    },
    () => {
      return new Promise<void>((resolve) => {
        runInTerminal(["build"]);

        // Give the terminal a moment to open, then resolve
        setTimeout(() => {
          vscode.window.showInformationMessage(
            "Build running in the Forge CLI terminal",
          );
          resolve();
        }, 1000);
      });
    },
  );
}
