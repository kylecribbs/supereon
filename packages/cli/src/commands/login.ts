import type { Command } from "commander";
import chalk from "chalk";
import { login, isAuthenticated, getClaims } from "../services/auth.js";

/**
 * Registers the `forge login` command.
 *
 * Initiates an SSO OIDC login flow. The user's browser is opened
 * for authentication, and the resulting token is stored locally.
 *
 * @param program - The parent Commander program.
 */
export function registerLoginCommand(program: Command): void {
  program
    .command("login")
    .description("Authenticate via SSO")
    .action(async () => {
      try {
        // Check if already logged in
        if (isAuthenticated()) {
          const claims = getClaims();
          console.log(
            chalk.green(
              `\n  ✓ Already authenticated as ${chalk.bold(claims?.email ?? "unknown")}\n`,
            ),
          );
          return;
        }

        console.log(
          chalk.cyan("\n  Opening browser for SSO authentication...\n"),
        );

        await login();

        const claims = getClaims();
        console.log(
          chalk.green(
            `\n  ✓ Successfully authenticated as ${chalk.bold(claims?.email ?? "unknown")}\n`,
          ),
        );
      } catch (error) {
        console.error(
          chalk.red(
            `\n  ✗ Login failed: ${(error as Error).message}\n`,
          ),
        );
        process.exit(1);
      }
    });
}
