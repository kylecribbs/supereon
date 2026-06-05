import type { Command } from "commander";
import chalk from "chalk";
import type { Environment, DeploymentStatus } from "@forge/shared";
import { loadForgeConfig, getProjectRoot } from "../services/config.js";
import { getGatewayClient } from "../services/gateway-client.js";
import { createSpinner } from "../services/spinner.js";

/**
 * Registers the `forge deploy --env <env>` command.
 *
 * Deploys the current application to the specified environment.
 * Polls the Gateway API until the deployment completes.
 *
 * @param program - The parent Commander program.
 */
export function registerDeployCommand(program: Command): void {
  program
    .command("deploy")
    .description("Deploy application to an environment")
    .requiredOption(
      "--env <env>",
      "Target environment (dev, staging, production)",
    )
    .action(async (options: { env: string }) => {
      try {
        const projectRoot = getProjectRoot();
        const config = loadForgeConfig(projectRoot);

        const environment = options.env as Environment;
        const validEnvs = ["dev", "staging", "production"];
        if (!validEnvs.includes(environment)) {
          console.error(
            chalk.red(
              `\n  ✗ Invalid environment "${environment}". Must be one of: ${validEnvs.join(", ")}\n`,
            ),
          );
          process.exit(1);
        }

        console.log(chalk.cyan("\n  Deploying:"));
        console.log(`    App:         ${chalk.bold(config.metadata.name)}`);
        console.log(`    Version:     ${chalk.bold(config.metadata.version)}`);
        console.log(`    Environment: ${chalk.bold(environment)}\n`);

        const client = getGatewayClient();

        // Initiate deployment
        const spinner = createSpinner("Initiating deployment...");
        spinner.start();

        const deployResult = await client.deploy({
          app: config.metadata.name,
          image: `${config.metadata.name}:${config.metadata.version}`,
          environment,
        });

        spinner.succeed(
          `Deployment initiated: ${deployResult.deploymentId}`,
        );

        // Poll for status
        const pollSpinner = createSpinner("Waiting for deployment...");
        pollSpinner.start();

        const terminalStates: DeploymentStatus[] = [
          "running",
          "failed",
          "rolled_back",
        ];
        let status: DeploymentStatus = "pending";

        while (!terminalStates.includes(status)) {
          await new Promise((resolve) => setTimeout(resolve, 3000));

          const statusResult = await client.getStatus(
            deployResult.deploymentId,
          );
          status = statusResult.status;

          pollSpinner.setText(
            `Deployment status: ${chalk.cyan(status)}`,
          );
        }

        if (status === "running") {
          pollSpinner.succeed("Deployment successful!");
          console.log(chalk.green(`\n  URL: ${chalk.bold(deployResult.url ?? "N/A")}`));
        } else {
          pollSpinner.fail(`Deployment ${status}`);
        }

        console.log("");
      } catch (error) {
        console.error(
          chalk.red(
            `\n  ✗ Deployment failed: ${(error as Error).message}\n`,
          ),
        );
        process.exit(1);
      }
    });
}
