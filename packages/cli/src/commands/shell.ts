import type { Command } from "commander";
import chalk from "chalk";
import { getPods, execInPod } from "../services/kubernetes.js";
import { createSpinner } from "../services/spinner.js";

/**
 * Default shell command to execute inside the container.
 */
const DEFAULT_COMMAND = ["/bin/sh"];

/**
 * Registers the `forge shell --app <name> --env <env>` command.
 *
 * Opens an interactive shell (kubectl exec) inside a running dev container
 * for the specified application and environment.
 *
 * @param program - The parent Commander program.
 */
export function registerShellCommand(program: Command): void {
  program
    .command("shell")
    .description("Open an interactive shell in a running container")
    .requiredOption("--app <name>", "Application name")
    .requiredOption("--env <env>", "Environment (dev, staging, production)")
    .option("--container <name>", "Container name (defaults to app name)")
    .action(
      async (
        options: {
          app: string;
          env: string;
          container?: string;
        },
      ) => {
        try {
          const { app, env } = options;
          const namespace = `forge-${app}-${env}`;
          const containerName =
            options.container ?? app;

          console.log(
            chalk.cyan(
              `\n  Opening shell to ${app} in ${env}...\n`,
            ),
          );

          const spinner = createSpinner(
            `Finding pods in namespace ${namespace}...`,
          );
          spinner.start();

          const pods = await getPods(namespace, `app=${app}`);

          if (pods.length === 0) {
            spinner.fail("No running pods found");
            console.error(
              chalk.yellow(
                `  No pods found in namespace "${namespace}" with label app=${app}\n`,
              ),
            );
            process.exit(1);
          }

          const pod = pods[0]!;
          spinner.succeed(`Found pod: ${pod}`);

          console.log(
            chalk.dim(
              `  Connecting to ${chalk.bold(pod)} (container: ${containerName})...\n`,
            ),
          );

          await execInPod(namespace, pod, [
            ...DEFAULT_COMMAND,
            "-c",
            containerName,
          ]);
        } catch (error) {
          console.error(
            chalk.red(
              `\n  ✗ Shell failed: ${(error as Error).message}\n`,
            ),
          );
          process.exit(1);
        }
      },
    );
}
