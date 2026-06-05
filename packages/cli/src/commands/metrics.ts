import type { Command } from "commander";
import chalk from "chalk";
import { getGatewayClient } from "../services/gateway-client.js";
import { createSpinner } from "../services/spinner.js";

/**
 * Formats a number with commas for readability.
 */
function fmt(n: number | undefined | null, fallback = "N/A"): string {
  if (n === undefined || n === null) return fallback;
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/**
 * Registers the `forge metrics --app <name>` command.
 *
 * Retrieves and displays application metrics from Prometheus via
 * the Gateway API.
 *
 * @param program - The parent Commander program.
 */
export function registerMetricsCommand(program: Command): void {
  program
    .command("metrics")
    .description("Show application metrics")
    .requiredOption("--app <name>", "Application name")
    .option("--env <env>", "Environment (dev)", "dev")
    .action(
      async (
        options: { app: string; env: string },
      ) => {
        try {
          const { app, env } = options;

          const spinner = createSpinner(
            `Fetching metrics for ${app} (${env})...`,
          );
          spinner.start();

          const client = getGatewayClient();

          let metrics;
          try {
            metrics = await client.getMetrics(app);
          } catch {
            // If Prometheus is not configured, show a meaningful message
            spinner.warn("Prometheus not available");
            console.log(
              chalk.yellow(`\n  Metrics not available for "${app}" (${env}).`),
            );
            console.log(
              chalk.dim(
                "  Prometheus is not configured or the Gateway API is unreachable.\n",
              ),
            );
            console.log(
              chalk.dim(
                "  To enable metrics, deploy Prometheus and configure FORGE_PROMETHEUS_URL.\n",
              ),
            );
            return;
          }

          spinner.succeed("Metrics retrieved");

          console.log(
            chalk.cyan(`\n  Metrics for ${chalk.bold(app)} (${env})\n`),
          );
          console.log(chalk.dim(`  ${"-".repeat(40)}`));
          console.log(`  Environment: ${chalk.bold(metrics.environment)}`);
          console.log(
            `  Status:      ${metrics.status ? chalk.green(metrics.status) : chalk.dim("unknown")}`,
          );
          console.log("");

          if (metrics.requestsTotal !== undefined) {
            console.log(`  ${chalk.bold("Requests")}`);
            console.log(`    Total:      ${fmt(metrics.requestsTotal)}`);
            console.log(`    Per second: ${fmt(metrics.requestsPerSecond)}`);
            console.log("");
          }

          if (metrics.latencyP99 !== undefined) {
            console.log(`  ${chalk.bold("Latency")}`);
            console.log(`    P99:        ${fmt(metrics.latencyP99)} ms`);
            console.log("");
          }

          if (metrics.errorRate !== undefined) {
            console.log(`  ${chalk.bold("Errors")}`);
            console.log(`    Rate:       ${fmt(metrics.errorRate)}%`);
            console.log("");
          }

          if (metrics.uptime !== undefined) {
            console.log(`  ${chalk.bold("Uptime")}`);
            console.log(`    Availability: ${fmt(metrics.uptime)}%`);
            console.log("");
          }

          // Render any extra key/value pairs not explicitly displayed
          const known = new Set([
            "appName", "environment", "requestsTotal", "requestsPerSecond",
            "latencyP99", "errorRate", "uptime", "status",
          ]);
          const extra = Object.entries(metrics).filter(
            ([k]) => !known.has(k),
          );
          if (extra.length > 0) {
            console.log(`  ${chalk.bold("Additional metrics")}`);
            for (const [key, value] of extra) {
              console.log(`    ${key}: ${value}`);
            }
            console.log("");
          }
        } catch (error) {
          console.error(
            chalk.red(
              `\n  ✗ Failed to fetch metrics: ${(error as Error).message}\n`,
            ),
          );
          process.exit(1);
        }
      },
    );
}
