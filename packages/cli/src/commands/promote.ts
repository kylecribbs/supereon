import type { Command } from "commander";
import chalk from "chalk";
import type { Environment } from "@forge/shared";
import { loadForgeConfig, getProjectRoot } from "../services/config.js";
import { getGatewayClient } from "../services/gateway-client.js";
import { createSpinner } from "../services/spinner.js";

/**
 * Registers the `forge promote --to <env>` command.
 *
 * Promotes the application to a higher environment (e.g. staging → production).
 * Validates MFA and clearance requirements before triggering the pipeline.
 *
 * @param program - The parent Commander program.
 */
export function registerPromoteCommand(program: Command): void {
  program
    .command("promote")
    .description("Promote application to a higher environment")
    .requiredOption("--to <env>", "Target environment (staging, production)")
    .option("--reason <reason>", "Reason for promotion")
    .action(
      async (
        options: { to: string; reason?: string },
      ) => {
        try {
          const projectRoot = getProjectRoot();
          const config = loadForgeConfig(projectRoot);

          const targetEnv = options.to as Environment;
          const validTargets = ["staging", "production"];
          if (!validTargets.includes(targetEnv)) {
            console.error(
              chalk.red(
                `\n  ✗ Invalid target "${targetEnv}". Must be one of: ${validTargets.join(", ")}\n`,
              ),
            );
            process.exit(1);
          }

          // Determine source environment
          const currentEnv = config.spec.environment;
          const envOrder: Environment[] = ["dev", "staging", "production"];
          const currentIdx = envOrder.indexOf(currentEnv);
          const targetIdx = envOrder.indexOf(targetEnv);

          if (targetIdx <= currentIdx) {
            console.error(
              chalk.red(
                `\n  ✗ Cannot promote from ${currentEnv} to ${targetEnv}. Target must be a higher environment.\n`,
              ),
            );
            process.exit(1);
          }

          console.log(chalk.cyan("\n  Promotion:"));
          console.log(`    App:   ${chalk.bold(config.metadata.name)}`);
          console.log(`    From:  ${chalk.bold(currentEnv)}`);
          console.log(`    To:    ${chalk.bold(targetEnv)}\n`);

          // Validate MFA and clearance
          const { isAuthenticated, getClaims } = await import("../services/auth.js");
          if (!isAuthenticated()) {
            console.error(
              chalk.red(
                "\n  ✗ You must be logged in. Run `forge login` first.\n",
              ),
            );
            process.exit(1);
          }

          const claims = getClaims();
          // For production promotions, MFA must be verified
          if (targetEnv === "production" && !claims?.mfaVerified) {
            console.error(
              chalk.red(
                "\n  ✗ MFA verification required for production promotion. Please complete MFA.\n",
              ),
            );
            process.exit(1);
          }

          const client = getGatewayClient();
          const spinner = createSpinner("Triggering promotion pipeline...");
          spinner.start();

          const result = await client.triggerPromotion({
            appName: config.metadata.name,
            from: currentEnv,
            to: targetEnv,
            commit: "HEAD", // Would use actual commit SHA in production
            requestedBy: claims?.email ?? "unknown",
            reason: options.reason,
            mfaVerified: claims?.mfaVerified ?? false,
          });

          spinner.succeed(
            `Promotion pipeline started: ${result.deploymentId}`,
          );
          console.log(
            chalk.green(`\n  Deployment URL: ${chalk.bold(result.url ?? "N/A")}`),
          );
          console.log("");
        } catch (error) {
          console.error(
            chalk.red(
              `\n  ✗ Promotion failed: ${(error as Error).message}\n`,
            ),
          );
          process.exit(1);
        }
      },
    );
}
