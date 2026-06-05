import * as vscode from "vscode";
import { execFile } from "node:child_process";

/**
 * Retrieve the configured forge CLI path from VS Code settings.
 */
export function getCliPath(): string {
  const config = vscode.workspace.getConfiguration("forge");
  return config.get<string>("cliPath", "forge");
}

/**
 * Retrieve the configured gateway URL from VS Code settings.
 */
export function getGatewayUrl(): string {
  const config = vscode.workspace.getConfiguration("forge");
  return config.get<string>("gatewayUrl", "http://localhost:8080");
}

/**
 * Run the forge CLI non-interactively and return stdout.
 *
 * Uses `child_process.execFile` for non-interactive queries.
 * The CLI process inherits FORGE_GATEWAY_URL from the environment
 * so commands like `deploy` and `compliance` reach the correct API.
 *
 * @param args - CLI arguments (e.g. `["init", "my-app", "--lang", "nodejs"]`)
 * @returns Trimmed stdout from the forge CLI.
 */
export async function runCommand(args: string[]): Promise<string> {
  const cliPath = getCliPath();
  const gatewayUrl = getGatewayUrl();

  return new Promise<string>((resolve, reject) => {
    execFile(
      cliPath,
      args,
      {
        encoding: "utf-8",
        maxBuffer: 10 * 1024 * 1024,
        env: {
          ...process.env,
          FORGE_GATEWAY_URL: gatewayUrl,
        },
      },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(stderr.trim() || error.message));
        } else {
          resolve(stdout.trim());
        }
      },
    );
  });
}

/**
 * Run the forge CLI in a visible VS Code terminal.
 *
 * Use this for long-running or interactive commands where the user
 * should see live output (e.g. `forge deploy --env dev`).
 *
 * @param args - CLI arguments.
 */
export function runInTerminal(args: string[]): void {
  const cliPath = getCliPath();
  const gatewayUrl = getGatewayUrl();

  const terminal = vscode.window.createTerminal("Forge CLI");
  const envString = `FORGE_GATEWAY_URL=${gatewayUrl}`;
  terminal.sendText(`${envString} ${cliPath} ${args.join(" ")}`);
  terminal.show();
}
