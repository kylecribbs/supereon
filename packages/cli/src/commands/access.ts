import type { Command } from "commander";
import chalk from "chalk";
import { getGatewayClient } from "../services/gateway-client.js";
import { createSpinner } from "../services/spinner.js";
import { isAuthenticated } from "../services/auth.js";

/**
 * Registers the `forge access` command group.
 *
 * Subcommands:
 *   request — Request temporary elevated access
 *   list    — List access requests
 *   approve — Approve a pending access request
 *
 * @param program - The parent Commander program.
 */
export function registerAccessCommand(program: Command): void {
  const access = program
    .command("access")
    .description("Manage access requests");

  // ------------------- request -------------------
  access
    .command("request")
    .description("Request temporary elevated access to a namespace")
    .requiredOption("--namespace <ns>", "Target namespace")
    .requiredOption("--duration <dur>", "Duration (e.g. 4h, 1d)")
    .requiredOption("--reason <reason>", "Justification for access")
    .action(
      async (
        options: {
          namespace: string;
          duration: string;
          reason: string;
        },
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

          const spinner = createSpinner(
            "Requesting access...",
          );
          spinner.start();

          const client = getGatewayClient();
          const result = await client.requestAccess(
            options.namespace,
            options.duration,
            options.reason,
          );

          spinner.succeed("Access request submitted");
          console.log(chalk.cyan("\n  Access Request:"));
          console.log(`    ID:        ${chalk.bold(result.id)}`);
          console.log(`    Namespace: ${chalk.bold(result.namespace)}`);
          console.log(`    Duration:  ${chalk.bold(result.duration)}`);
          console.log(`    Status:    ${chalk.yellow(result.status)}`);
          console.log(
            `    Requested: ${chalk.dim(result.requestedAt)}`,
          );
          console.log("");
        } catch (error) {
          console.error(
            chalk.red(
              `\n  ✗ Access request failed: ${(error as Error).message}\n`,
            ),
          );
          process.exit(1);
        }
      },
    );

  // ------------------- list -------------------
  access
    .command("list")
    .description("List access requests")
    .option("--pending", "Only show pending requests")
    .action(async (options: { pending?: boolean }) => {
      try {
        const spinner = createSpinner(
          "Fetching access requests...",
        );
        spinner.start();

        const client = getGatewayClient();
        const requests = await client.listAccessRequests(
          options.pending,
        );

        spinner.succeed(
          `Found ${requests.length} request(s)`,
        );

        if (requests.length === 0) {
          console.log(
            chalk.yellow("\n  No access requests found.\n"),
          );
          return;
        }

        console.log(chalk.cyan("\n  Access Requests:\n"));
        for (const req of requests) {
          const statusColor =
            req.status === "approved"
              ? chalk.green
              : req.status === "denied"
                ? chalk.red
                : req.status === "pending"
                  ? chalk.yellow
                  : chalk.gray;

          console.log(
            `  ${chalk.bold(req.id)}  ${statusColor(req.status)}`,
          );
          console.log(`    Namespace: ${req.namespace}`);
          console.log(
            `    User:      ${req.userId}`,
          );
          console.log(`    Duration:  ${req.duration}`);
          console.log(`    Reason:    ${req.reason}`);
          if (req.approvedBy) {
            console.log(
              `    Approved:  ${req.approvedBy}`,
            );
          }
          console.log("");
        }
      } catch (error) {
        console.error(
          chalk.red(
            `\n  ✗ Failed to list requests: ${(error as Error).message}\n`,
          ),
        );
        process.exit(1);
      }
    });

  // ------------------- approve -------------------
  access
    .command("approve")
    .description("Approve a pending access request")
    .requiredOption("--request <id>", "Access request ID to approve")
    .action(async (options: { request: string }) => {
      try {
        if (!isAuthenticated()) {
          console.error(
            chalk.red(
              "\n  ✗ You must be logged in. Run `forge login` first.\n",
            ),
          );
          process.exit(1);
        }

        const spinner = createSpinner(
          `Approving request ${options.request}...`,
        );
        spinner.start();

        const client = getGatewayClient();
        const result = await client.approveAccessRequest(
          options.request,
        );

        spinner.succeed("Request approved");

        console.log(chalk.cyan("\n  Approved:"));
        console.log(`    ID:        ${chalk.bold(result.id)}`);
        console.log(`    Namespace: ${chalk.bold(result.namespace)}`);
        console.log(
          `    Status:    ${chalk.green(result.status)}`,
        );
        console.log(
          `    Expires:   ${chalk.dim(result.expiresAt ?? "N/A")}`,
        );
        console.log("");
      } catch (error) {
        console.error(
          chalk.red(
            `\n  ✗ Failed to approve request: ${(error as Error).message}\n`,
          ),
        );
        process.exit(1);
      }
    });
}
