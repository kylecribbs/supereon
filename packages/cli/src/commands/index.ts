/**
 * Command registration functions for the Forge CLI.
 *
 * Each module exports a single `register*Command(program: Command): void`
 * function that attaches its subcommand to the provided Commander program.
 *
 * @packageDocumentation
 */

export { registerInitCommand } from "./init.js";
export { registerBuildCommand } from "./build.js";
export { registerDeployCommand } from "./deploy.js";
export { registerPromoteCommand } from "./promote.js";
export { registerInstallCommand } from "./install.js";
export { registerShellCommand } from "./shell.js";
export { registerSecretsCommand } from "./secrets.js";
export { registerDbCommand } from "./db.js";
export { registerComplianceCommand } from "./compliance.js";
export { registerSspCommand } from "./ssp.js";
export { registerAccessCommand } from "./access.js";
export { registerCheckCommand } from "./check.js";
export { registerLoginCommand } from "./login.js";
export { registerLogsCommand } from "./logs.js";
export { registerMetricsCommand } from "./metrics.js";

// Air-gapped platform commands
export { registerPlatformInstallCommand } from "./platform-install.js";
export { registerPlatformUpgradeCommand } from "./platform-upgrade.js";
export { registerPackageCommand } from "./package-bundle.js";
