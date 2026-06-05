import { execSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Command } from "commander";
import chalk from "chalk";
import { loadForgeConfig, saveForgeConfig, getProjectRoot } from "../services/config.js";
import { createSpinner } from "../services/spinner.js";
import { MigrationService } from "../services/migration.js";
import { EncryptionService } from "../services/encryption.js";

/**
 * Resolve the database URL from config or environment.
 */
function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Set it to a PostgreSQL connection string.",
    );
  }
  return url;
}

/**
 * Retrieves the migrations directory path, either absolute or relative
 * to the project root.
 */
function getMigrationsDir(optionsDir?: string): string {
  if (optionsDir) {
    return optionsDir.startsWith("/")
      ? optionsDir
      : join(getProjectRoot(), optionsDir);
  }
  return process.env.MIGRATIONS_DIR ?? "./migrations";
}

/**
 * Registers the `forge db` command group.
 *
 * Subcommands:
 *   shell              — Open an interactive psql shell
 *   migrate <name>     — Generate a new migration file
 *   migrate:apply      — Apply pending migrations
 *   migrate:rollback   — Rollback the last batch of migrations
 *   encrypt-column     — Generate encryption migration for a column
 *   status             — Show applied/pending migrations
 *
 * @param program - The parent Commander program.
 */
export function registerDbCommand(program: Command): void {
  const db = program
    .command("db")
    .description("Database operations");

  // ------------------- shell -------------------
  db
    .command("shell")
    .description("Open an interactive psql shell to the app database")
    .option("--env <env>", "Environment (dev)", "dev")
    .action(async (options: { env: string }) => {
      try {
        const config = loadForgeConfig();
        const namespace = `forge-${config.metadata.name}-${options.env}`;

        console.log(
          chalk.cyan(
            `\n  Opening database shell for ${config.metadata.name} (${options.env})...\n`,
          ),
        );

        // Use kubectl to exec psql — the cluster provides credentials via sidecar
        const cmd = [
          "kubectl",
          "exec",
          "-n",
          namespace,
          `deploy/${config.metadata.name}`,
          "--",
          "psql",
          "-U",
          config.metadata.name,
          "-d",
          config.metadata.name,
        ];

        execSync(cmd.join(" "), { stdio: "inherit" });
      } catch (error) {
        console.error(
          chalk.red(
            `\n  ✗ Database shell failed: ${(error as Error).message}\n`,
          ),
        );
        process.exit(1);
      }
    });

  // ------------------- migrate <name> (generate) -------------------
  db
    .command("migrate")
    .description("Generate a new migration file")
    .argument("<name>", "Descriptive name for the migration (e.g. add_users_table)")
    .option("--dir <path>", "Migrations directory", "./migrations")
    .action(
      async (name: string, options: { dir: string }) => {
        try {
          const migrationsDir = getMigrationsDir(options.dir);
          const dbUrl = getDatabaseUrl();

          // Override the env var so MigrationService picks it up
          process.env.MIGRATIONS_DIR = migrationsDir;

          const service = new MigrationService(dbUrl);
          const filePath = await service.generateMigration(name);
          await service.close();

          console.log(
            chalk.green(
              `\n  ✓ Migration generated:\n    ${chalk.bold(filePath)}\n`,
            ),
          );
        } catch (error) {
          console.error(
            chalk.red(
              `\n  ✗ Failed to generate migration: ${(error as Error).message}\n`,
            ),
          );
          process.exit(1);
        }
      },
    );

  // ------------------- migrate:apply -------------------
  db
    .command("migrate:apply")
    .description("Apply all pending migrations")
    .option("--dir <path>", "Migrations directory", "./migrations")
    .action(
      async (options: { dir: string }) => {
        try {
          const migrationsDir = getMigrationsDir(options.dir);
          process.env.MIGRATIONS_DIR = migrationsDir;

          const dbUrl = getDatabaseUrl();
          const service = new MigrationService(dbUrl);
          const spinner = createSpinner("Ensuring migrations table...");
          spinner.start();

          await service.ensureMigrationsTable();
          spinner.succeed("Migrations table ready");

          const applySpinner = createSpinner("Applying pending migrations...");
          applySpinner.start();

          const result = await service.applyMigrations();

          if (result.errors.length > 0) {
            applySpinner.fail(`Migration failed`);
            for (const err of result.errors) {
              console.error(chalk.red(`  ✗ ${err}`));
            }
            process.exit(1);
          }

          if (result.applied.length === 0) {
            applySpinner.succeed("No pending migrations to apply");
          } else {
            applySpinner.succeed(
              `Applied ${result.applied.length} migration(s)`,
            );
            for (const name of result.applied) {
              console.log(chalk.green(`  ✓ ${name}`));
            }
          }

          await service.close();
        } catch (error) {
          console.error(
            chalk.red(
              `\n  ✗ Migration apply failed: ${(error as Error).message}\n`,
            ),
          );
          process.exit(1);
        }
      },
    );

  // ------------------- migrate:rollback -------------------
  db
    .command("migrate:rollback")
    .description("Rollback the last batch of migrations")
    .option("--dir <path>", "Migrations directory", "./migrations")
    .action(
      async (options: { dir: string }) => {
        try {
          const migrationsDir = getMigrationsDir(options.dir);
          process.env.MIGRATIONS_DIR = migrationsDir;

          const dbUrl = getDatabaseUrl();
          const service = new MigrationService(dbUrl);
          const spinner = createSpinner("Rolling back last batch...");
          spinner.start();

          const result = await service.rollback();

          if (result.errors.length > 0) {
            spinner.fail("Rollback failed");
            for (const err of result.errors) {
              console.error(chalk.red(`  ✗ ${err}`));
            }
            process.exit(1);
          }

          if (result.rolled_back.length === 0) {
            spinner.succeed("Nothing to roll back");
          } else {
            spinner.succeed(
              `Rolled back ${result.rolled_back.length} migration(s)`,
            );
            for (const name of result.rolled_back) {
              console.log(chalk.yellow(`  ← ${name}`));
            }
          }

          await service.close();
        } catch (error) {
          console.error(
            chalk.red(
              `\n  ✗ Rollback failed: ${(error as Error).message}\n`,
            ),
          );
          process.exit(1);
        }
      },
    );

  // ------------------- encrypt-column -------------------
  db
    .command("encrypt-column")
    .description("Generate an encryption migration for a column")
    .argument("<table.column>", "Table and column to encrypt (e.g. users.email)")
    .option("--key-ref <key>", "current_setting key for encryption key", "app.encryption_key")
    .option("--dir <path>", "Migrations directory", "./migrations")
    .action(
      async (
        tableColumn: string,
        options: { keyRef: string; dir: string },
      ) => {
        try {
          const projectRoot = getProjectRoot();
          const config = loadForgeConfig(projectRoot);

          const parts = tableColumn.split(".");
          if (parts.length !== 2) {
            console.error(
              chalk.red(
                '\n  ✗ Invalid format. Use "table.column" (e.g. users.email)\n',
              ),
            );
            process.exit(1);
          }

          const table = parts[0]!;
          const column = parts[1]!;

          // Mark column in forge.yaml config
          let dataDecl = config.spec.data.find(
            (d) => d.table === table,
          );

          if (!dataDecl) {
            config.spec.data.push({
              table,
              classification: "confidential",
              fields: [
                {
                  name: column,
                  type: "text",
                  classification: "confidential",
                  encrypted: true,
                },
              ],
            });
          } else {
            if (!dataDecl.fields) {
              dataDecl.fields = [];
            }

            const field = dataDecl.fields.find(
              (f) => f.name === column,
            );
            if (field) {
              field.encrypted = true;
            } else {
              dataDecl.fields.push({
                name: column,
                type: "text",
                classification: "confidential",
                encrypted: true,
              });
            }
          }

          saveForgeConfig(config, projectRoot);

          // Generate migration SQL files
          const dbUrl = getDatabaseUrl();
          const encryptionService = new EncryptionService(dbUrl);
          const migrationService = new MigrationService(dbUrl);

          const migrationsDir = getMigrationsDir(options.dir);
          process.env.MIGRATIONS_DIR = migrationsDir;

          const [upSql, downSql] =
            await encryptionService.generateEncryptColumnMigration(
              table,
              column,
              options.keyRef,
            );

          const timestamp = new Date()
            .toISOString()
            .replace(/[-:]/g, "")
            .replace(/\.\d{3}/, "")
            .replace("T", "_")
            .slice(0, 15);

          const sanitised = `encrypt_${table}_${column}`;
          const baseName = `${timestamp}_${sanitised}`;

          // Ensure migrations dir exists
          if (!existsSync(migrationsDir)) {
            mkdirSync(migrationsDir, { recursive: true });
          }

          const upPath = join(migrationsDir, `${baseName}.sql`);
          writeFileSync(upPath, upSql, "utf-8");

          const downPath = join(migrationsDir, `${baseName}_down.sql`);
          writeFileSync(downPath, downSql, "utf-8");

          await encryptionService.close();
          await migrationService.close();

          console.log(
            chalk.green(
              `\n  ✓ Column "${tableColumn}" marked for encryption\n`,
            ),
          );
          console.log(chalk.cyan(`    UP:   ${upPath}`));
          console.log(chalk.cyan(`    DOWN: ${downPath}\n`));
        } catch (error) {
          console.error(
            chalk.red(
              `\n  ✗ Failed to encrypt column: ${(error as Error).message}\n`,
            ),
          );
          process.exit(1);
        }
      },
    );

  // ------------------- status -------------------
  db
    .command("status")
    .description("Show applied and pending migrations")
    .option("--dir <path>", "Migrations directory", "./migrations")
    .action(
      async (options: { dir: string }) => {
        try {
          const migrationsDir = getMigrationsDir(options.dir);
          process.env.MIGRATIONS_DIR = migrationsDir;

          const dbUrl = getDatabaseUrl();
          const service = new MigrationService(dbUrl);
          const spinner = createSpinner("Fetching migration status...");
          spinner.start();

          await service.ensureMigrationsTable();
          const applied = await service.getAppliedMigrations();
          const pending = await service.getPendingMigrations();

          spinner.succeed("Migration status retrieved");

          console.log(chalk.cyan("\n  Migration Status\n"));

          if (applied.length === 0) {
            console.log(
              chalk.yellow("  No migrations have been applied yet.\n"),
            );
          } else {
            console.log(
              chalk.green(`  ${chalk.bold("Applied")} (${applied.length}):\n`),
            );
            for (const record of applied) {
              console.log(
                `    ${chalk.bold(record.name)}  batch=${record.batch}  ${chalk.dim(record.applied_at.toISOString())}`,
              );
            }
            console.log("");
          }

          if (pending.length === 0) {
            console.log(
              chalk.green("  ✓ All migrations are applied.\n"),
            );
          } else {
            console.log(
              chalk.yellow(
                `  ${chalk.bold("Pending")} (${pending.length}):\n`,
              ),
            );
            for (const name of pending) {
              console.log(`    ${name}`);
            }
            console.log("");
          }

          await service.close();
        } catch (error) {
          console.error(
            chalk.red(
              `\n  ✗ Failed to get migration status: ${(error as Error).message}\n`,
            ),
          );
          process.exit(1);
        }
      },
    );
}
