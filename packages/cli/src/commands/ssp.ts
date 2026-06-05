import type { Command } from "commander";
import chalk from "chalk";
import { loadForgeConfig } from "../services/config.js";
import { getGatewayClient } from "../services/gateway-client.js";
import { createSpinner } from "../services/spinner.js";

/**
 * Registers the `forge ssp generate --impact <level>` command.
 *
 * Triggers the generation of a System Security Plan (SSP) document
 * for the current application at the specified impact level.
 *
 * @param program - The parent Commander program.
 */
export function registerSspCommand(program: Command): void {
  program
    .command("ssp")
    .description("System Security Plan (SSP) operations")
    .command("generate")
    .description("Generate SSP document")
    .requiredOption(
      "--impact <level>",
      "Impact level (low, moderate, high)",
    )
    .action(async (options: { impact: string }) => {
      try {
        const validImpacts = ["low", "moderate", "high"];
        if (!validImpacts.includes(options.impact)) {
          console.error(
            chalk.red(
              `\n  ✗ Invalid impact level "${options.impact}". Must be one of: ${validImpacts.join(", ")}\n`,
            ),
          );
          process.exit(1);
        }

        const config = loadForgeConfig();
        const appName = config.metadata.name;

        const spinner = createSpinner(
          `Generating SSP for ${appName} at ${options.impact} impact...`,
        );
        spinner.start();

        const client = getGatewayClient();
        const result = await client.generateSsp(
          appName,
          options.impact,
        );

        spinner.succeed("SSP generated successfully");
        console.log(
          chalk.green(`\n  SSP document: ${chalk.bold(result.path)}\n`),
        );
      } catch (error) {
        console.error(
          chalk.red(
            `\n  ✗ SSP generation failed: ${(error as Error).message}\n`,
          ),
        );
        process.exit(1);
      }
    });
}
