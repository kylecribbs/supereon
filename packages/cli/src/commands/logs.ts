import type { Command } from "commander";
import chalk from "chalk";
import { streamLogs } from "../services/kubernetes.js";
import { createSpinner } from "../services/spinner.js";

/**
 * Registers the `forge logs --app <name>` command.
 *
 * Streams application logs from Kubernetes pods matching the app name.
 *
 * @param program - The parent Commander program.
 */
export function registerLogsCommand(program: Command): void {
  program
    .command("logs")
    .description("Stream application logs")
    .requiredOption("--app <name>", "Application name")
    .option("--env <env>", "Environment (dev)", "dev")
    .option("-f", "Follow log output", false)
    .option("--tail <lines>", "Number of recent lines", "100")
    .action(
      async (
        options: {
          app: string;
          env: string;
          f: boolean;
          tail: string;
        },
      ) => {
        try {
          const namespace = `forge-${options.app}-${options.env}`;
          const tailLines = parseInt(options.tail, 10) || 100;

          console.log(
            chalk.cyan(
              `\n  Streaming logs for ${options.app} (${options.env})...\n`,
            ),
          );

          const spinner = createSpinner(
            `Connecting to ${namespace}...`,
          );
          spinner.start();

          await streamLogs(
            namespace,
            `app=${options.app}`,
            options.f,
            tailLines,
          );
        } catch (error) {
          console.error(
            chalk.red(
              `\n  ✗ Failed to stream logs: ${(error as Error).message}\n`,
            ),
          );
          process.exit(1);
        }
      },
    );
}
