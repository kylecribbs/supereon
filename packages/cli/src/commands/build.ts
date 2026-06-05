import type { Command } from "commander";
import chalk from "chalk";
import { loadForgeConfig, getProjectRoot } from "../services/config.js";
import { buildImage, tagImage, scanImage } from "../services/docker.js";

/**
 * Registers the `forge build` command.
 *
 * Builds a Docker image from the current project, tags it for the
 * Harbor registry, and runs a Trivy vulnerability scan.
 *
 * @param program - The parent Commander program.
 */
export function registerBuildCommand(program: Command): void {
  program
    .command("build")
    .description("Build and scan the application container image")
    .action(async () => {
      try {
        const projectRoot = getProjectRoot();
        const config = loadForgeConfig(projectRoot);

        console.log(chalk.cyan("\n  Building application:"));
        console.log(`    Name:    ${chalk.bold(config.metadata.name)}`);
        console.log(`    Version: ${chalk.bold(config.metadata.version)}`);
        console.log(`    Impact:  ${chalk.bold(config.spec.impact)}\n`);

        // Build image
        const localTag = `${config.metadata.name}:${config.metadata.version}`;
        const digest = await buildImage(projectRoot, localTag);

        // Tag for Harbor registry
        const harborRegistry =
          process.env.FORGE_HARBOR_URL ?? "harbor.forge.sh";
        const harborTag = `${harborRegistry}/forge/${config.metadata.name}:${config.metadata.version}`;
        await tagImage(localTag, harborTag);

        // Run Trivy scan (warning only — does not block)
        const scanResult = await scanImage(localTag);

        console.log(chalk.green("\n  Build summary:"));
        console.log(`    Image:    ${chalk.bold(localTag)}`);
        console.log(`    Digest:   ${chalk.bold(digest)}`);
        console.log(`    Registry: ${chalk.bold(harborTag)}`);
        console.log(`    Scan:     ${chalk.yellow(scanResult.summary)}`);
        console.log("");
      } catch (error) {
        console.error(
          chalk.red(`\n  ✗ Build failed: ${(error as Error).message}\n`),
        );
        process.exit(1);
      }
    });
}
