/**
 * `forge upgrade` — Upgrade an existing SecureAI Forge installation.
 *
 * Loads a new offline bundle and converges the cluster to the new version.
 * Most upgrades are container image swaps.  Schema DDL is re-applied
 * idempotently.  Best-effort with verbose failure diagnostics.
 *
 * @module commands/platform-upgrade
 */

import type { Command } from "commander";
import chalk from "chalk";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse as parseYaml } from "yaml";

import {
  loadBundle,
  verifyChecksums,
  loadImagesLocal,
  loadAndPushImages,
  upgradeCharts,
  convergeDatabase,
  waitForDatabase,
  getBundleVersion,
  generateDiagnosticReport,
  printStepSummary,
} from "../services/installer/index.js";
import type {
  ForgePlatformConfig,
  UpgradeOptions,
  InstallResult,
  StepResult,
  ComponentName,
} from "../services/installer/index.js";
import { createSpinner } from "../services/spinner.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CONFIG_FILENAME = "forge-config.yaml";

// ---------------------------------------------------------------------------
// Command registration
// ---------------------------------------------------------------------------

export function registerPlatformUpgradeCommand(program: Command): void {
  program
    .command("upgrade")
    .description("Upgrade SecureAI Forge to a new version from an offline bundle")
    .argument("<bundle>", "Path to new offline bundle (.tar.gz or directory)")
    .option("--config <path>", "Path to forge-config.yaml")
    .option("--skip <components...>", "Skip specific components during upgrade")
    .option("--verbose", "Verbose output with full diagnostics")
    .option("--timeout <seconds>", "Timeout per Helm operation (default: 300)", "300")
    .action(async (bundlePath: string, rawOpts: Record<string, unknown>) => {
      const opts: UpgradeOptions = {
        bundle: resolve(bundlePath),
        config: rawOpts.config as string | undefined,
        skip: parseSkipFlags(rawOpts.skip),
        verbose: rawOpts.verbose as boolean ?? false,
        timeout: parseInt(rawOpts.timeout as string, 10) || 300,
      };

      await executeUpgrade(opts);
    });
}

// ---------------------------------------------------------------------------
// Implementation
// ---------------------------------------------------------------------------

async function executeUpgrade(opts: UpgradeOptions): Promise<void> {
  const overallStart = Date.now();
  const steps: StepResult[] = [];

  try {
    // ── Load existing config ────────────────────────────────
    const config = loadConfig(opts.config);

    console.log(chalk.cyan(`\n  Upgrading SecureAI Forge (current: v${config.status.version || "unknown"})\n`));

    // Apply --skip flags
    for (const skip of opts.skip) {
      config.components[skip] = false;
    }

    const ns = config.cluster.namespace;

    // ── Load new bundle ─────────────────────────────────────
    const spinner = createSpinner("Loading new bundle...");
    spinner.start();

    const bundle = await loadBundle(opts.bundle);
    const newVersion = getBundleVersion(bundle);

    spinner.succeed(`New bundle: v${newVersion}`);

    if (config.status.version === newVersion) {
      console.log(chalk.yellow(`\n  Already at version v${newVersion}. Nothing to upgrade.`));
      return;
    }

    // ── Verify checksums ────────────────────────────────────
    if (opts.verbose) {
      const csSpinner = createSpinner("Verifying checksums...");
      csSpinner.start();
      const errors = await verifyChecksums(bundle);
      if (errors.length > 0) {
        csSpinner.fail("Checksum verification failed");
        for (const e of errors) console.error(chalk.red(`  ${e}`));
        process.exit(1);
      }
      csSpinner.succeed("Checksums verified");
    }

    // ── Load new images ─────────────────────────────────────
    console.log(chalk.cyan("\n── Loading new container images ──"));

    // Determine registry URL from existing config
    const registryUrl = config.registry.url;
    const hasRegistry = registryUrl && (config.registry.mode as string) !== "none";

    if (hasRegistry && registryUrl) {
      const imageResults = await loadAndPushImages(bundle, {
        registryUrl,
        registryNamespace: config.registry.namespace,
        verbose: opts.verbose,
      });
      steps.push(...imageResults);
    } else {
      const imageResults = await loadImagesLocal(bundle, opts.verbose);
      steps.push(...imageResults);
    }

    // ── Upgrade Helm charts ─────────────────────────────────
    console.log(chalk.cyan("\n── Upgrading Helm charts ──"));

    let databaseUrl = "";
    if (config.components.postgres && config.postgres.mode === "deploy") {
      const pgPassword = config.postgres.password || "forge";
      databaseUrl = `postgresql://${config.postgres.username}:${pgPassword}@postgres.${ns}.svc.cluster.local:${config.postgres.port}/${config.postgres.database}`;
    }

    const imageRegistry = hasRegistry && registryUrl
      ? `${registryUrl}/${config.registry.namespace}`
      : "";

    const chartResults = await upgradeCharts(bundle, {
      namespace: ns,
      components: config.components,
      imageRegistry,
      databaseUrl,
      tlsSecretName: config.tls.mode !== "none" ? "forge-tls" : "",
      ingressHost: config.ingress.host,
      verbose: opts.verbose,
      timeout: opts.timeout,
    });
    steps.push(...chartResults);

    // ── Re-converge database ────────────────────────────────
    if (config.components.postgres && databaseUrl) {
      console.log(chalk.cyan("\n── Converging database schema ──"));

      const waitResult = await waitForDatabase(ns, opts.timeout, opts.verbose);
      steps.push(waitResult);

      if (waitResult.ok) {
        const dbResult = await convergeDatabase(bundle, {
          databaseUrl,
          namespace: ns,
          localPsql: false,
          verbose: opts.verbose,
        });
        steps.push(dbResult);
      }
    }

    // ── Update status ───────────────────────────────────────
    const { writeFileSync } = await import("node:fs");
    const { stringify: stringifyYaml } = await import("yaml");

    config.status.version = newVersion;
    config.status.upgradedAt = new Date().toISOString();

    const yaml = stringifyYaml(config, { indent: 2 });
    const configPath = opts.config
      ? resolve(opts.config)
      : join(process.cwd(), CONFIG_FILENAME);
    writeFileSync(configPath, yaml, "utf-8");

    // ── Summary ─────────────────────────────────────────────
    const totalMs = Date.now() - overallStart;
    const ok = steps.every((s) => s.ok);

    const result: InstallResult = {
      ok,
      version: newVersion,
      steps,
      totalDurationMs: totalMs,
      summary: ok
        ? `Upgraded to SecureAI Forge v${newVersion}`
        : `Upgrade to v${newVersion} completed with errors`,
    };

    printStepSummary(result);

    if (ok) {
      console.log("");
      console.log(chalk.green(`  Upgraded: v${config.status.version} → v${newVersion}`));
      console.log(chalk.green("  Upgrade complete."));
      console.log("");
    } else {
      console.log("");
      console.log(chalk.yellow("  Upgrade completed with errors."));
      if (opts.verbose) {
        const report = generateDiagnosticReport(result, ns);
        console.log(report);
      } else {
        console.log(chalk.dim("  Run with --verbose for detailed diagnostics."));
      }
    }
  } catch (err) {
    console.error(chalk.red(`\n  Upgrade failed: ${(err as Error).message}\n`));
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function loadConfig(configPath?: string): ForgePlatformConfig {
  const path = configPath
    ? resolve(configPath)
    : join(process.cwd(), CONFIG_FILENAME);

  if (!existsSync(path)) {
    throw new Error(
      `forge-config.yaml not found at ${path}.\n  Run 'forge install' first, or specify --config.`,
    );
  }

  const raw = readFileSync(path, "utf-8");
  const parsed = parseYaml(raw);

  if (!parsed || parsed.apiVersion !== "forge.sh/v1alpha1") {
    throw new Error("Invalid forge-config.yaml");
  }

  return parsed as ForgePlatformConfig;
}

function parseSkipFlags(skip: unknown): ComponentName[] {
  if (!skip) return [];
  if (typeof skip === "string") {
    return skip.split(",").map((s) => s.trim() as ComponentName).filter(Boolean);
  }
  if (Array.isArray(skip)) {
    return skip as ComponentName[];
  }
  return [];
}
