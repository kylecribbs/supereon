import type { Command } from "commander";
import chalk from "chalk";
import { loadForgeConfig, saveForgeConfig, getProjectRoot } from "../services/config.js";
import { getGatewayClient } from "../services/gateway-client.js";
import { createSpinner } from "../services/spinner.js";

/**
 * Registers the `forge secrets` command group.
 *
 * Subcommands:
 *   mount     — Mount a secret from a Vault path
 *   generate  — Create a generated secret with rotation
 *   list      — List secrets for the current app
 *   rotate    — Trigger secret rotation
 *
 * @param program - The parent Commander program.
 */
export function registerSecretsCommand(program: Command): void {
  const secrets = program
    .command("secrets")
    .description("Manage application secrets");

  // ------------------- mount -------------------
  secrets
    .command("mount")
    .description("Mount a secret from a Vault path")
    .argument("<name>", "Secret name")
    .requiredOption("--vault-path <path>", "Vault path to the secret")
    .option("--vault-key <key>", "Specific key within the Vault path")
    .action(
      async (
        name: string,
        options: { vaultPath: string; vaultKey?: string },
      ) => {
        try {
          const projectRoot = getProjectRoot();
          const config = loadForgeConfig(projectRoot);

          // Check if secret already exists
          const existing = config.spec.secrets.find(
            (s) => s.name === name,
          );
          if (existing) {
            console.error(
              chalk.red(
                `\n  ✗ Secret "${name}" already exists in forge.yaml\n`,
              ),
            );
            process.exit(1);
          }

          config.spec.secrets.push({
            name,
            type: "vault-ref",
            path: options.vaultKey
              ? `${options.vaultPath}#${options.vaultKey}`
              : options.vaultPath,
          });

          saveForgeConfig(config, projectRoot);
          console.log(
            chalk.green(
              `\n  ✓ Secret "${name}" mounted from ${options.vaultPath}\n`,
            ),
          );
        } catch (error) {
          console.error(
            chalk.red(
              `\n  ✗ Failed to mount secret: ${(error as Error).message}\n`,
            ),
          );
          process.exit(1);
        }
      },
    );

  // ------------------- generate -------------------
  secrets
    .command("generate")
    .description("Generate a new secret with automatic rotation")
    .argument("<name>", "Secret name")
    .option(
      "--rotation <duration>",
      "Rotation interval (e.g. 24h, 7d, 30d)",
      "30d",
    )
    .action(
      async (
        name: string,
        options: { rotation: string },
      ) => {
        try {
          const projectRoot = getProjectRoot();
          const config = loadForgeConfig(projectRoot);

          config.spec.secrets.push({
            name,
            type: "generated",
            rotation: options.rotation,
          });

          saveForgeConfig(config, projectRoot);
          console.log(
            chalk.green(
              `\n  ✓ Secret "${name}" registered with ${options.rotation} rotation\n`,
            ),
          );
        } catch (error) {
          console.error(
            chalk.red(
              `\n  ✗ Failed to generate secret: ${(error as Error).message}\n`,
            ),
          );
          process.exit(1);
        }
      },
    );

  // ------------------- list -------------------
  secrets
    .command("list")
    .description("List secrets configured for the current app")
    .action(async () => {
      try {
        const config = loadForgeConfig();

        if (config.spec.secrets.length === 0) {
          console.log(
            chalk.yellow("\n  No secrets configured for this app.\n"),
          );
          return;
        }

        console.log(chalk.cyan("\n  Configured secrets:\n"));
        for (const secret of config.spec.secrets) {
          const typeColor =
            secret.type === "vault-ref"
              ? chalk.blue
              : secret.type === "generated"
                ? chalk.magenta
                : chalk.gray;
          console.log(
            `  ${chalk.bold(secret.name)}  ${typeColor(`(${secret.type})`)}`,
          );
          if (secret.path) {
            console.log(`    Path: ${chalk.dim(secret.path)}`);
          }
          if (secret.rotation) {
            console.log(`    Rotation: ${chalk.dim(secret.rotation)}`);
          }
        }
        console.log("");
      } catch (error) {
        console.error(
          chalk.red(
            `\n  ✗ Failed to list secrets: ${(error as Error).message}\n`,
          ),
        );
        process.exit(1);
      }
    });

  // ------------------- rotate -------------------
  secrets
    .command("rotate")
    .description("Trigger rotation of a secret")
    .argument("<name>", "Secret name to rotate")
    .action(async (name: string) => {
      try {
        const spinner = createSpinner(
          `Triggering rotation for secret "${name}"...`,
        );
        spinner.start();

        // Trigger rotation via the Gateway API
        const client = getGatewayClient();
        const result = await client.rotateSecret(name);

        spinner.succeed(
          result.message ?? `Rotation triggered for "${name}"`,
        );
        console.log(
          chalk.dim(
            "  The secret will be rotated according to its configured schedule.\n",
          ),
        );
      } catch (error) {
        console.error(
          chalk.red(
            `\n  ✗ Failed to rotate secret: ${(error as Error).message}\n`,
          ),
        );
        process.exit(1);
      }
    });
}
