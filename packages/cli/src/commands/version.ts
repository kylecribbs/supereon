import type { Command } from "commander";
import chalk from "chalk";

/**
 * Registers the `forge version` command (also served by `--version` flag).
 *
 * @param program - The parent Commander program.
 */
export function registerVersionCommand(program: Command): void {
  program
    .command("version")
    .description("Print the CLI version")
    .action(async () => {
      // Read from package.json at runtime
      const pkg: { version?: string } = { version: "0.1.0" };
      try {
        const { readFileSync } = await import("node:fs");
        const { join, dirname } = await import("node:path");
        const { fileURLToPath } = await import("node:url");
        const pkgPath = join(
          dirname(fileURLToPath(import.meta.url)),
          "..",
          "..",
          "package.json",
        );
        const raw = readFileSync(pkgPath, "utf-8");
        Object.assign(pkg, JSON.parse(raw));
      } catch {
        // Fallback to hardcoded version
      }

      console.log(chalk.cyan(`forge v${pkg.version ?? "0.1.0"}`));
      console.log(
        chalk.dim(
          "SecureAI Forge — AI Application Development Stack for Regulated Environments",
        ),
      );
    });
}
