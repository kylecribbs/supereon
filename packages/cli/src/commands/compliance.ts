import type { Command } from "commander";
import chalk from "chalk";
import { loadForgeConfig } from "../services/config.js";
import { getGatewayClient } from "../services/gateway-client.js";
import { createSpinner } from "../services/spinner.js";

/**
 * Registers the `forge compliance status` command.
 *
 * Fetches and displays the compliance dashboard for the current application
 * in the terminal.
 *
 * @param program - The parent Commander program.
 */
export function registerComplianceCommand(program: Command): void {
  program
    .command("compliance")
    .description("View compliance status for the application")
    .command("status")
    .description("Display compliance dashboard")
    .action(async () => {
      try {
        const config = loadForgeConfig();
        const appName = config.metadata.name;

        const spinner = createSpinner(
          `Fetching compliance status for ${appName}...`,
        );
        spinner.start();

        const client = getGatewayClient();
        const status = await client.getComplianceStatus(appName);

        spinner.succeed("Compliance status retrieved");

        // Display compliance dashboard
        console.log(chalk.cyan("\n  Compliance Dashboard"));
        console.log(chalk.dim(`  ${"=".repeat(50)}`));
        console.log(`  App:         ${chalk.bold(status.appName)}`);
        console.log(`  Environment: ${chalk.bold(status.environment)}`);
        console.log(`  Impact:      ${chalk.bold(status.impact)}`);
        console.log("");

        const total = status.totalControls;
        const implemented = status.implemented;
        const partial = status.partial;
        const planned = status.planned;
        const notApplicable = status.notApplicable;

        // Calculate completion percentage
        const applicable = total - notApplicable;
        const pctComplete =
          applicable > 0
            ? Math.round(
                ((implemented + partial) / applicable) * 100,
              )
            : 0;

        console.log(
          `  Controls:    ${chalk.bold(String(total))} total`,
        );
        console.log(
          `  Implemented: ${chalk.green(String(implemented))}`,
        );
        console.log(
          `  Partial:     ${chalk.yellow(String(partial))}`,
        );
        console.log(
          `  Planned:     ${chalk.blue(String(planned))}`,
        );
        console.log(
          `  N/A:         ${chalk.gray(String(notApplicable))}`,
        );
        console.log(
          `  Complete:    ${pctComplete >= 80 ? chalk.green(`${pctComplete}%`) : pctComplete >= 50 ? chalk.yellow(`${pctComplete}%`) : chalk.red(`${pctComplete}%`)}`,
        );
        console.log("");

        // Drift detection
        if (status.driftDetected) {
          console.log(
            chalk.yellow(
              "  ⚠ Configuration drift detected! Run `forge build` to reconcile.\n",
            ),
          );
        } else {
          console.log(
            chalk.green("  ✓ No configuration drift detected\n"),
          );
        }

        if (status.lastAssessment) {
          console.log(
            chalk.dim(
              `  Last assessed: ${status.lastAssessment}\n`,
            ),
          );
        }
      } catch (error) {
        console.error(
          chalk.red(
            `\n  ✗ Compliance check failed: ${(error as Error).message}\n`,
          ),
        );
        process.exit(1);
      }
    });
}
