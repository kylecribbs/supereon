import type { Command } from "commander";
import chalk from "chalk";
import { getGatewayClient } from "../services/gateway-client.js";
import { isAuthenticated, getClaims } from "../services/auth.js";
import { createSpinner } from "../services/spinner.js";

/**
 * Registers the `forge check --action <action> --target <target>` command.
 *
 * Performs an ABAC (Attribute-Based Access Control) policy check against
 * the Gateway API and displays the result.
 *
 * @param program - The parent Commander program.
 */
export function registerCheckCommand(program: Command): void {
  program
    .command("check")
    .description("Check if an action is allowed by policy")
    .requiredOption("--action <action>", "Action to check (e.g. deploy:production)")
    .requiredOption("--target <target>", "Target resource (e.g. app:my-service)")
    .action(
      async (
        options: { action: string; target: string },
      ) => {
        try {
          if (!isAuthenticated()) {
            console.error(
              chalk.red(
                "\n  ✗ You must be logged in. Run `forge login` first.\n",
              ),
            );
            process.exit(1);
          }

          const claims = getClaims();

          const spinner = createSpinner(
            `Checking policy for "${options.action}" on "${options.target}"...`,
          );
          spinner.start();

          const client = getGatewayClient();
          const result = await client.abacCheck({
            action: options.action,
            resource: options.target,
            attributes: claims ?? {
              sub: "",
              email: "",
              groups: [],
              clearance: "internal",
              department: "",
              mfaVerified: false,
            },
          });

          if (result.allowed) {
            spinner.succeed("Action is allowed");
            console.log(
              chalk.green(
                `\n  ✓ "${chalk.bold(options.action)}" on "${chalk.bold(options.target)}" is permitted\n`,
              ),
            );
          } else {
            spinner.fail("Action is denied");
            console.log(
              chalk.red(
                `\n  ✗ "${chalk.bold(options.action)}" on "${chalk.bold(options.target)}" is denied\n`,
              ),
            );
            if (result.reason) {
              console.log(
                chalk.yellow(`  Reason: ${result.reason}`),
              );
            }
            if (
              result.missingAttributes &&
              result.missingAttributes.length > 0
            ) {
              console.log(
                chalk.yellow(
                  `  Missing attributes: ${result.missingAttributes.join(", ")}`,
                ),
              );
            }
            console.log("");
          }
        } catch (error) {
          console.error(
            chalk.red(
              `\n  ✗ Policy check failed: ${(error as Error).message}\n`,
            ),
          );
          process.exit(1);
        }
      },
    );
}
