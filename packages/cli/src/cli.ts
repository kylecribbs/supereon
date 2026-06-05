import { Command } from "commander";

import { registerInitCommand } from "./commands/init.js";
import { registerBuildCommand } from "./commands/build.js";
import { registerDeployCommand } from "./commands/deploy.js";
import { registerPromoteCommand } from "./commands/promote.js";
import { registerInstallCommand } from "./commands/install.js";
import { registerShellCommand } from "./commands/shell.js";
import { registerSecretsCommand } from "./commands/secrets.js";
import { registerDbCommand } from "./commands/db.js";
import { registerComplianceCommand } from "./commands/compliance.js";
import { registerSspCommand } from "./commands/ssp.js";
import { registerAccessCommand } from "./commands/access.js";
import { registerCheckCommand } from "./commands/check.js";
import { registerLoginCommand } from "./commands/login.js";
import { registerLogsCommand } from "./commands/logs.js";
import { registerMetricsCommand } from "./commands/metrics.js";

// Air-gapped installer commands
import { registerPlatformInstallCommand } from "./commands/platform-install.js";
import { registerPlatformUpgradeCommand } from "./commands/platform-upgrade.js";
import { registerPackageCommand } from "./commands/package-bundle.js";

/**
 * Creates and configures the root Commander program with all subcommands.
 *
 * @returns The configured Commander {@link Command} instance.
 */
export function createProgram(): Command {
  const program = new Command();

  program
    .name("forge")
    .description(
      "SecureAI Forge — AI Application Development Stack for Regulated Environments",
    )
    .version("0.1.0");

  // Developer commands
  registerInitCommand(program);
  registerBuildCommand(program);
  registerDeployCommand(program);
  registerPromoteCommand(program);
  registerInstallCommand(program);  // forge add (library packages)
  registerShellCommand(program);
  registerSecretsCommand(program);
  registerDbCommand(program);
  registerComplianceCommand(program);
  registerSspCommand(program);
  registerAccessCommand(program);
  registerCheckCommand(program);
  registerLoginCommand(program);
  registerLogsCommand(program);
  registerMetricsCommand(program);

  // Air-gapped platform commands
  registerPlatformInstallCommand(program);  // forge install
  registerPlatformUpgradeCommand(program);  // forge upgrade
  registerPackageCommand(program);          // forge package

  return program;
}
