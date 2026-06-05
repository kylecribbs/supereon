import * as vscode from "vscode";
import { runInTerminal } from "../services/forge-cli";

const ENVIRONMENTS = [
  { label: "dev", description: "Development environment" },
  { label: "staging", description: "Staging / pre-production" },
  { label: "production", description: "Production environment" },
];

/**
 * `Forge: Deploy` command.
 *
 * Prompts the user to select a target environment, then runs
 * `forge deploy --env <env>` in a VS Code terminal for live output.
 */
export async function forgeDeploy(): Promise<void> {
  const env = await vscode.window.showQuickPick(ENVIRONMENTS, {
    placeHolder: "Select deployment environment",
  });
  if (!env) return;

  const confirm = await vscode.window.showInformationMessage(
    `Deploy to ${env.label}?`,
    { modal: true },
    "Deploy",
  );
  if (!confirm) return;

  vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `Deploying to ${env.label}…`,
      cancellable: false,
    },
    () => {
      return new Promise<void>((resolve) => {
        runInTerminal(["deploy", "--env", env.label]);

        setTimeout(() => {
          vscode.window.showInformationMessage(
            `Deploy to ${env.label} running in the Forge CLI terminal`,
          );
          resolve();
        }, 1000);
      });
    },
  );
}
