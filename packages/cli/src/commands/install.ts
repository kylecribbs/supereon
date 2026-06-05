import { execSync } from "node:child_process";
import type { Command } from "commander";
import chalk from "chalk";
import inquirer from "inquirer";
import { loadForgeConfig, saveForgeConfig, getProjectRoot } from "../services/config.js";
import { getGatewayClient } from "../services/gateway-client.js";
import { createSpinner } from "../services/spinner.js";

// ── Approved library types ─────────────────────────────────

interface ApprovedLibEntry {
  name: string;
  versionRange?: string;
  license?: string;
  approvedBy?: string;
  approvedAt?: string;
}

interface ApprovedLibraries {
  python?: ApprovedLibEntry[];
  node?: ApprovedLibEntry[];
  [lang: string]: ApprovedLibEntry[] | undefined;
}

/**
 * Language name mapping (forge.yaml language → ConfigMap key).
 */
const LANG_TO_KEY: Record<string, string> = {
  nodejs: "node",
  python: "python",
};

/**
 * Fetches the approved libraries list from the cluster ConfigMap.
 * Falls back to an empty list if the ConfigMap is not accessible
 * (e.g. running outside a cluster).
 */
function fetchApprovedLibraries(): ApprovedLibraries {
  try {
    const raw = execSync(
      `kubectl get configmap approved-libs -n forge-platform -o jsonpath='{.data.libraries\\.json}' 2>/dev/null`,
      { encoding: "utf-8", timeout: 5000 },
    ).trim();
    if (!raw) return {};
    return JSON.parse(raw) as ApprovedLibraries;
  } catch {
    // ConfigMap not accessible — return empty list
    return {};
  }
}

/**
 * Returns the set of approved package names for a given language.
 *
 * @param language - The runtime language (e.g. "nodejs", "python").
 * @returns Set of approved package names (lowercase).
 */
function getApprovedPackageNames(language: string): Set<string> {
  const records = fetchApprovedLibraries();
  const key = LANG_TO_KEY[language] ?? language;
  const entries = records[key] ?? [];
  return new Set(entries.map((e) => e.name.toLowerCase()));
}

/**
 * Registers the `forge add <package>` command.
 *
 * Checks the approved library registry. If the package is approved,
 * installs it and updates forge.yaml. Otherwise, creates an approval request.
 *
 * Note: `forge install` is now the platform installation command.
 * This library install command is available as `forge add`.
 *
 * @param program - The parent Commander program.
 */
export function registerInstallCommand(program: Command): void {
  program
    .command("add")
    .description("Install an approved library or request approval")
    .argument("<package>", "Package name to install")
    .option("--version <version>", "Package version")
    .action(
      async (
        pkg: string,
        options: { version?: string },
      ) => {
        try {
          const projectRoot = getProjectRoot();
          const config = loadForgeConfig(projectRoot);
          const language = config.spec.language;
          const version = options.version;

          // ── Check against the approved-libs ConfigMap ──────────
          const approvedNames = getApprovedPackageNames(language);
          const isApproved = approvedNames.has(pkg.toLowerCase());

          if (isApproved) {
            // Install the approved package
            const spinner = createSpinner(
              `Installing approved package: ${pkg}...`,
            );
            spinner.start();

            // Use npm/pip based on the project language
            if (language === "nodejs") {
              execSync(`npm install ${pkg}${version ? `@${version}` : ""}`, {
                cwd: projectRoot,
                stdio: "pipe",
              });
            } else if (language === "python") {
              execSync(
                `pip install ${pkg}${version ? `==${version}` : ""}`,
                { cwd: projectRoot, stdio: "pipe" },
              );
            }

            // Update forge.yaml dependencies
            const existing = config.spec.dependencies.find(
              (d) => d.name === pkg,
            );
            if (existing) {
              existing.approved = true;
              if (version) existing.version = version;
            } else {
              config.spec.dependencies.push({
                name: pkg,
                version,
                approved: true,
              });
            }

            saveForgeConfig(config, projectRoot);
            spinner.succeed(`Package "${pkg}" installed and registered`);
          } else {
            // Package not approved — submit library approval request
            console.log(
              chalk.yellow(`\n  ⚠ Package "${pkg}" is not in the approved registry for ${language}.`),
            );
            console.log(chalk.yellow("  An approval request will be created.\n"));

            const { reason } = await inquirer.prompt<{ reason: string }>([
              {
                type: "input",
                name: "reason",
                message: "Why do you need this package?",
                validate: (input: string) =>
                  input.length > 0 ? true : "Reason is required",
              },
            ]);

            const spinner = createSpinner("Creating approval request...");
            spinner.start();

            // Submit the library approval request via the Gateway API
            const client = getGatewayClient();
            const result = await client.requestLibraryApproval(
              pkg,
              version ?? "latest",
              reason,
            );

            spinner.succeed("Approval request created");
            console.log(
              chalk.green(
                `\n  Request submitted for "${pkg}".`,
              ),
            );
            console.log(
              chalk.dim(
                `  Version: ${result.packageName}@${version ?? "latest"}`,
              ),
            );
            console.log(
              chalk.dim(
                `  Reason: ${reason}`,
              ),
            );
            console.log(
              chalk.dim(
                "  Status: pending — a security admin will review this request.\n",
              ),
            );
          }
        } catch (error) {
          console.error(
            chalk.red(
              `\n  ✗ Install failed: ${(error as Error).message}\n`,
            ),
          );
          process.exit(1);
        }
      },
    );
}
