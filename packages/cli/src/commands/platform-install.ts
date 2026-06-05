/**
 * `forge install` — Air-gapped platform installation.
 *
 * Installs the entire SecureAI Forge platform from an offline bundle
 * into a Kubernetes cluster.  Runs the interactive wizard on first run
 * and persists configuration to `forge-config.yaml`.
 *
 * @module commands/platform-install
 */

import type { Command } from "commander";
import chalk from "chalk";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";

import {
  loadBundle,
  verifyChecksums,
  loadImagesLocal,
  loadAndPushImages,
  ensureRegistry,
  ensureIngress,
  ensureCertManager,
  installCharts,
  convergeDatabase,
  waitForDatabase,
  getBundleVersion,
  runWizard,
  generateDiagnosticReport,
  printStepSummary,
  blankPlatformConfig,
} from "../services/installer/index.js";
import type {
  ForgePlatformConfig,
  InstallOptions,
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

export function registerPlatformInstallCommand(program: Command): void {
  program
    .command("install")
    .description("Install SecureAI Forge platform from an offline bundle")
    .argument("<bundle>", "Path to offline bundle (.tar.gz or directory)")
    .option("--config <path>", "Path to forge-config.yaml (skip wizard)")
    .option("--skip <components...>", "Skip specific components (comma-separated)")
    .option("--namespace <ns>", "Kubernetes namespace override")
    .option("--context <ctx>", "kubectl context override")
    .option("--reconfigure", "Re-run the interactive wizard")
    .option("--verbose", "Verbose output with full diagnostics")
    .option("--timeout <seconds>", "Timeout per Helm operation (default: 300)", "300")
    .action(async (bundlePath: string, rawOpts: Record<string, unknown>) => {
      const opts: InstallOptions = {
        bundle: resolve(bundlePath),
        config: rawOpts.config as string | undefined,
        skip: parseSkipFlags(rawOpts.skip),
        namespace: rawOpts.namespace as string | undefined,
        context: rawOpts.context as string | undefined,
        reconfigure: rawOpts.reconfigure as boolean ?? false,
        verbose: rawOpts.verbose as boolean ?? false,
        timeout: parseInt(rawOpts.timeout as string, 10) || 300,
      };

      await executeInstall(opts);
    });
}

// ---------------------------------------------------------------------------
// Implementation
// ---------------------------------------------------------------------------

async function executeInstall(opts: InstallOptions): Promise<void> {
  const overallStart = Date.now();
  const steps: StepResult[] = [];

  try {
    // ── 1. Load bundle ─────────────────────────────────────
    const spinner = createSpinner("Loading offline bundle...");
    spinner.start();

    const bundle = await loadBundle(opts.bundle);
    const version = getBundleVersion(bundle);

    spinner.succeed(`Bundle loaded: v${version} (${bundle.manifest.images.length} images, ${bundle.manifest.charts.length} charts)`);

    // ── 2. Verify checksums ────────────────────────────────
    if (opts.verbose) {
      const checksumSpinner = createSpinner("Verifying checksums...");
      checksumSpinner.start();
      const errors = await verifyChecksums(bundle);
      if (errors.length > 0) {
        checksumSpinner.fail(`Checksum verification failed:`);
        for (const e of errors) {
          console.error(chalk.red(`  ${e}`));
        }
        process.exit(1);
      }
      checksumSpinner.succeed("All checksums verified");
    }

    // ── 3. Load or create configuration ────────────────────
    let config = await loadOrCreateConfig(opts);

    // Apply --skip flags
    for (const skip of opts.skip) {
      config.components[skip] = false;
    }

    // Apply overrides
    if (opts.namespace) config.cluster.namespace = opts.namespace;
    if (opts.context) config.cluster.context = opts.context;

    // Save config
    saveConfig(config, process.cwd());

    const ns = config.cluster.namespace;

    // ── 4. Set kubectl context ─────────────────────────────
    if (config.cluster.context) {
      try {
        const { execSync } = await import("node:child_process");
        execSync(`kubectl config use-context ${config.cluster.context}`, {
          stdio: "pipe",
          timeout: 10_000,
        });
      } catch {
        console.warn(chalk.yellow(`  Warning: Could not switch to context "${config.cluster.context}"`));
      }
    }

    // ── 5. Container images ────────────────────────────────
    console.log(chalk.cyan("\n── Loading container images ──"));

    let registryUrl = "";

    if (config.registry.mode !== "none" as string) {
      // Deploy/detect registry first if needed
      if (config.components.registry) {
        const regResult = await ensureRegistry(
          bundle,
          config.registry.mode === "existing" ? "existing" : "auto",
          config.registry.url,
          { namespace: ns, verbose: opts.verbose, timeout: opts.timeout },
        );
        steps.push(regResult.result);
        registryUrl = regResult.url;
      }

      // Load images and push to registry
      if (registryUrl) {
        const imageResults = await loadAndPushImages(bundle, {
          registryUrl,
          registryNamespace: config.registry.namespace,
          verbose: opts.verbose,
        });
        steps.push(...imageResults);
      } else {
        // No registry — load locally (for single-node clusters)
        const imageResults = await loadImagesLocal(bundle, opts.verbose);
        steps.push(...imageResults);
      }
    } else {
      // Load images locally
      const imageResults = await loadImagesLocal(bundle, opts.verbose);
      steps.push(...imageResults);
    }

    // ── 6. Ingress ─────────────────────────────────────────
    console.log(chalk.cyan("\n── Configuring ingress ──"));
    const ingressResult = await ensureIngress(config.ingress.type, {
      namespace: ns,
      verbose: opts.verbose,
    });
    steps.push(ingressResult);

    // ── 7. Cert-manager / TLS ──────────────────────────────
    console.log(chalk.cyan("\n── Configuring TLS ──"));
    const certResult = await ensureCertManager({
      namespace: ns,
      tlsMode: config.tls.mode,
      certFile: config.tls.cert,
      keyFile: config.tls.key,
      host: config.ingress.host,
      verbose: opts.verbose,
      timeout: opts.timeout,
    });
    steps.push(certResult);

    // ── 8. Helm charts ─────────────────────────────────────
    console.log(chalk.cyan("\n── Installing Helm charts ──"));

    // Build database URL if deploying postgres
    let databaseUrl = "";
    if (config.components.postgres && config.postgres.mode === "deploy") {
      const pgPassword = config.postgres.password || "forge";
      databaseUrl = `postgresql://${config.postgres.username}:${pgPassword}@postgres.${ns}.svc.cluster.local:${config.postgres.port}/${config.postgres.database}`;
    } else if (config.postgres.mode === "existing") {
      const pgPassword = config.postgres.password;
      databaseUrl = `postgresql://${config.postgres.username}:${pgPassword}@${config.postgres.host}:${config.postgres.port}/${config.postgres.database}`;
    }

    const chartResults = await installCharts(bundle, {
      namespace: ns,
      components: config.components,
      imageRegistry: registryUrl ? `${registryUrl}/${config.registry.namespace}` : "",
      databaseUrl,
      tlsSecretName: config.tls.mode !== "none" ? "forge-tls" : "",
      ingressHost: config.ingress.host,
      verbose: opts.verbose,
      timeout: opts.timeout,
    });
    steps.push(...chartResults);

    // ── 9. Database convergence ─────────────────────────────
    if (config.components.postgres && databaseUrl) {
      console.log(chalk.cyan("\n── Converging database schema ──"));

      // Wait for postgres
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

    // ── 10. Update status ──────────────────────────────────
    const now = new Date().toISOString();
    if (!config.status.installedAt) {
      config.status.installedAt = now;
    }
    config.status.version = version;
    config.status.upgradedAt = now;
    saveConfig(config, process.cwd());

    // ── Summary ────────────────────────────────────────────
    const totalMs = Date.now() - overallStart;
    const ok = steps.every((s) => s.ok);

    const result: InstallResult = {
      ok,
      version,
      steps,
      totalDurationMs: totalMs,
      summary: ok
        ? `SecureAI Forge v${version} installed successfully`
        : `Installation completed with errors`,
    };

    printStepSummary(result);

    if (ok) {
      console.log("");
      console.log(chalk.green("══════════════════════════════════════════════════"));
      console.log(chalk.green(`  SecureAI Forge v${version} — Installed Successfully!`));
      console.log(chalk.green("══════════════════════════════════════════════════"));
      console.log("");
      console.log(`  URL:         http${config.tls.mode !== "none" ? "s" : ""}://${config.ingress.host}`);
      console.log(`  Namespace:   ${ns}`);
      console.log(`  Credentials: admin@forge.local / admin`);
      console.log("");
      console.log("  Next steps:");
      console.log("    1. Access the Forge UI");
      console.log("    2. Go to Settings → AI Providers → Configure your backend");
      console.log("    3. Create a workspace and start building!");
      console.log("");
    } else {
      console.log("");
      console.log(chalk.yellow("Installation completed with errors. See diagnostics above."));

      if (opts.verbose) {
        const report = generateDiagnosticReport(result, ns);
        console.log(report);
      } else {
        console.log(chalk.dim("  Run with --verbose for detailed diagnostics."));
      }
    }
  } catch (err) {
    console.error(chalk.red(`\n  Installation failed: ${(err as Error).message}\n`));
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// Config helpers
// ---------------------------------------------------------------------------

async function loadOrCreateConfig(opts: InstallOptions): Promise<ForgePlatformConfig> {
  // 1. Explicit config path
  if (opts.config) {
    const configPath = resolve(opts.config);
    if (!existsSync(configPath)) {
      throw new Error(`Config file not found: ${configPath}`);
    }
    return loadConfigFromPath(configPath);
  }

  // 2. Look for forge-config.yaml in current directory
  const localConfig = join(process.cwd(), CONFIG_FILENAME);
  if (existsSync(localConfig) && !opts.reconfigure) {
    console.log(chalk.dim("  Found existing forge-config.yaml — reusing configuration"));
    return loadConfigFromPath(localConfig);
  }

  // 3. Run the interactive wizard
  let existing: ForgePlatformConfig | undefined;
  if (existsSync(localConfig)) {
    existing = loadConfigFromPath(localConfig);
  }

  return runWizard(existing);
}

function loadConfigFromPath(path: string): ForgePlatformConfig {
  const raw = readFileSync(path, "utf-8");
  const parsed = parseYaml(raw);
  // Basic validation
  if (!parsed || parsed.apiVersion !== "forge.sh/v1alpha1" || parsed.kind !== "PlatformConfig") {
    throw new Error(`Invalid forge-config.yaml: expected apiVersion=forge.sh/v1alpha1, kind=PlatformConfig`);
  }
  // Merge with defaults
  const config = blankPlatformConfig();
  return { ...config, ...parsed };
}

function saveConfig(config: ForgePlatformConfig, dir: string): void {
  const yaml = stringifyYaml(config, { indent: 2 });
  const path = join(dir, CONFIG_FILENAME);
  writeFileSync(path, yaml, "utf-8");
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
