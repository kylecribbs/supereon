/**
 * `forge package` — Build an offline deployment bundle.
 *
 * Produces a versioned `.tar.gz` archive containing:
 *   forge-vX.Y.Z/
 *   ├── manifest.json
 *   ├── images/          — docker save tarballs
 *   ├── charts/          — packaged Helm charts
 *   ├── migrations/      — SQL convergence scripts
 *   ├── bin/             — forge CLI binary (optional)
 *   └── config/          — default values / templates
 *
 * @module commands/package-bundle
 */

import type { Command } from "commander";
import chalk from "chalk";
import {
  existsSync,
  mkdirSync,
  writeFileSync,
  readdirSync,
  copyFileSync,
  createReadStream,
} from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { execSync } from "node:child_process";

import type { BundleManifest, BundleImage, PackageOptions } from "../services/installer/types.js";
import { createSpinner } from "../services/spinner.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_CHARTS = [
  "postgres",
  "model-proxy",
  "gateway-api",
  "forge-ui",
  "workspace-agent",
  "monitoring",
  "vault",
  "registry",
  "opa-policies",
];

const DEFAULT_IMAGES: { name: string; dockerfile: string; context: string }[] = [
  { name: "forge/forge-ui:latest", dockerfile: "packages/forge-ui/Dockerfile", context: "." },
  { name: "forge/workspace-agent:latest", dockerfile: "packages/workspace-agent/Dockerfile", context: "." },
  { name: "forge/model-proxy:latest", dockerfile: "packages/model-proxy/Dockerfile", context: "packages/model-proxy" },
  { name: "forge/gateway-api:latest", dockerfile: "packages/gateway-api/Dockerfile", context: "packages/gateway-api" },
  { name: "forge/cli:latest", dockerfile: "packages/cli/Dockerfile", context: "." },
  { name: "postgres:17", dockerfile: "", context: "" }, // pulled from registry
];

// ---------------------------------------------------------------------------
// Command registration
// ---------------------------------------------------------------------------

export function registerPackageCommand(program: Command): void {
  program
    .command("package")
    .description("Build an offline deployment bundle (.tar.gz)")
    .option("--version <version>", "Bundle version (defaults to package.json version)")
    .option("--arch <arch>", "Target architecture", "amd64")
    .option("--output <dir>", "Output directory", "./dist")
    .option("--charts-dir <path>", "Custom Helm charts directory", "./charts")
    .option("--migrations-dir <path>", "Custom migrations directory", "./packages/forge-ui/db/migrations")
    .option("--include-bin", "Include the forge CLI binary in the bundle")
    .option("--skip-images", "Skip Docker image building and saving")
    .action(async (rawOpts: Record<string, unknown>) => {
      const opts: PackageOptions = {
        version: rawOpts.version as string | undefined,
        arch: (rawOpts.arch as "amd64" | "arm64") || "amd64",
        output: rawOpts.output as string | undefined,
        chartsDir: rawOpts.chartsDir as string | undefined,
        migrationsDir: rawOpts.migrationsDir as string | undefined,
        includeBin: rawOpts.includeBin as boolean ?? false,
      };

      await executePackage(opts, rawOpts.skipImages as boolean ?? false);
    });
}

// ---------------------------------------------------------------------------
// Implementation
// ---------------------------------------------------------------------------

async function executePackage(opts: PackageOptions, skipImages: boolean): Promise<void> {
  const version = opts.version ?? getVersion();
  const outputDir = resolve(opts.output ?? "./dist");
  const bundleName = `forge-v${version}`;
  const bundleDir = join(outputDir, bundleName);

  console.log(chalk.cyan(`\n  Building offline bundle: ${bundleName}\n`));

  // ── Create bundle directory structure ────────────────────
  const dirs = ["images", "charts", "migrations", "bin", "config"];
  for (const dir of dirs) {
    mkdirSync(join(bundleDir, dir), { recursive: true });
  }

  // ── 1. Build and save container images ───────────────────
  const images: BundleImage[] = [];

  if (!skipImages) {
    console.log(chalk.cyan("── Building container images ──"));
    for (const imgDef of DEFAULT_IMAGES) {
      const spinner = createSpinner(`  ${imgDef.name}`);
      spinner.start();

      try {
        // Skip images that are just pulled (like postgres:17)
        if (!imgDef.dockerfile) {
          // Just pull the image
          execSync(`docker pull --platform linux/${opts.arch} ${imgDef.name}`, {
            stdio: "pipe",
            timeout: 300_000,
          });
        } else {
          // Build the image
          execSync(
            `docker build --platform linux/${opts.arch} -t ${imgDef.name} -f ${imgDef.dockerfile} ${imgDef.context}`,
            { stdio: "pipe", timeout: 300_000 },
          );
        }

        // Save to tar
        const tarName = imgDef.name.replace(/[\/:]/g, "_") + ".tar";
        const tarPath = join(bundleDir, "images", tarName);

        execSync(`docker save -o "${tarPath}" ${imgDef.name}`, {
          stdio: "pipe",
          timeout: 300_000,
        });

        const sha256 = await sha256File(tarPath);

        images.push({
          name: imgDef.name,
          file: `images/${tarName}`,
          sha256,
        });

        spinner.succeed(`  ${imgDef.name} — saved`);
      } catch (err) {
        spinner.fail(`  ${imgDef.name} — ${(err as Error).message}`);
      }
    }
  }

  // ── 2. Package Helm charts ───────────────────────────────
  console.log(chalk.cyan("\n── Packaging Helm charts ──"));
  const chartsDir = resolve(opts.chartsDir ?? "./charts");
  const chartEntries: BundleManifest["charts"] = [];

  for (const chartName of DEFAULT_CHARTS) {
    const chartPath = join(chartsDir, chartName);
    if (!existsSync(chartPath)) {
      console.warn(chalk.yellow(`  Skipping ${chartName} — directory not found`));
      continue;
    }

    try {
      // Package the chart
      const tarball = execSync(
        `helm package "${chartPath}" -d "${join(bundleDir, "charts")}"`,
        { encoding: "utf-8", stdio: "pipe" },
      ).trim();

      const tarName = tarball.split("/").pop() ?? `${chartName}-0.1.0.tgz`;
      const chartVersion = parseChartVersion(join(chartPath, "Chart.yaml"));

      chartEntries.push({
        name: chartName,
        version: chartVersion,
        path: `charts/${tarName}`,
      });

      console.log(`  Packaged: ${chartName}-${chartVersion}.tgz`);
    } catch (err) {
      console.warn(chalk.yellow(`  Failed to package ${chartName}: ${(err as Error).message}`));
    }
  }

  // ── 3. Copy migrations ───────────────────────────────────
  console.log(chalk.cyan("\n── Copying migrations ──"));
  const migrationsDir = resolve(opts.migrationsDir ?? "./packages/forge-ui/db/migrations");
  const migrationEntries: BundleManifest["migrations"] = [];

  if (existsSync(migrationsDir)) {
    const files = readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const src = join(migrationsDir, file);
      const dst = join(bundleDir, "migrations", file);
      copyFileSync(src, dst);

      const sha256 = await sha256File(dst);
      migrationEntries.push({ name: file, sha256 });
      console.log(`  Copied: ${file}`);
    }
  } else {
    console.warn(chalk.yellow(`  Migrations directory not found: ${migrationsDir}`));
  }

  // ── 4. Include CLI binary ────────────────────────────────
  let binEntry: BundleManifest["bin"] = null;

  if (opts.includeBin) {
    console.log(chalk.cyan("\n── Including CLI binary ──"));
    try {
      // Build the CLI
      execSync("pnpm --filter @forge/cli build", { stdio: "pipe", timeout: 60_000 });
      const binPath = join(bundleDir, "bin", "forge");

      // Copy from dist
      if (existsSync("packages/cli/dist/index.js")) {
        copyFileSync("packages/cli/dist/index.js", binPath);
        const sha256 = await sha256File(binPath);
        binEntry = { path: "bin/forge", sha256 };
        console.log("  Included: forge CLI binary");
      }
    } catch (err) {
      console.warn(chalk.yellow(`  Failed to include binary: ${(err as Error).message}`));
    }
  }

  // ── 5. Write manifest.json ───────────────────────────────
  console.log(chalk.cyan("\n── Writing manifest.json ──"));

  const manifest: BundleManifest = {
    version,
    createdAt: new Date().toISOString(),
    arch: opts.arch,
    charts: chartEntries,
    images,
    migrations: migrationEntries,
    bin: binEntry,
    checksums: {
      tarball: "", // filled after tarball creation
    },
  };

  writeFileSync(
    join(bundleDir, "manifest.json"),
    JSON.stringify(manifest, null, 2),
    "utf-8",
  );

  console.log("  manifest.json written");

  // ── 6. Create tarball ────────────────────────────────────
  console.log(chalk.cyan("\n── Creating .tar.gz archive ──"));

  const tarballName = `${bundleName}-${opts.arch}.tar.gz`;
  const tarballPath = join(outputDir, tarballName);

  execSync(`tar -czf "${tarballPath}" -C "${outputDir}" "${bundleName}"`, {
    stdio: "pipe",
    timeout: 600_000,
  });

  const tarballSha256 = await sha256File(tarballPath);

  // Update manifest with tarball checksum
  manifest.checksums.tarball = tarballSha256;
  writeFileSync(
    join(bundleDir, "manifest.json"),
    JSON.stringify(manifest, null, 2),
    "utf-8",
  );

  // Re-create tarball with updated checksum
  execSync(`tar -czf "${tarballPath}" -C "${outputDir}" "${bundleName}"`, {
    stdio: "pipe",
    timeout: 600_000,
  });

  // ── Summary ──────────────────────────────────────────────
  console.log("");
  console.log(chalk.green("══════════════════════════════════════════════════"));
  console.log(chalk.green(`  Bundle created: ${tarballName}`));
  console.log(chalk.green("══════════════════════════════════════════════════"));
  console.log(`  Version:     ${version}`);
  console.log(`  Architecture: ${opts.arch}`);
  console.log(`  Images:      ${images.length}`);
  console.log(`  Charts:      ${chartEntries.length}`);
  console.log(`  Migrations:  ${migrationEntries.length}`);
  console.log(`  Location:    ${tarballPath}`);
  console.log(`  SHA-256:     ${tarballSha256}`);
  console.log("");
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getVersion(): string {
  try {
    const pkg = JSON.parse(
      execSync("cat package.json", { encoding: "utf-8" }),
    );
    return pkg.version ?? "0.1.0";
  } catch {
    return "0.1.0";
  }
}

function parseChartVersion(chartYamlPath: string): string {
  try {
    const content = execSync(`cat "${chartYamlPath}"`, { encoding: "utf-8" });
    const match = content.match(/version:\s*["']?([^"'\n]+)/);
    return match?.[1]?.trim() ?? "0.1.0";
  } catch {
    return "0.1.0";
  }
}

async function sha256File(filePath: string): Promise<string> {
  const hash = createHash("sha256");
  const stream = createReadStream(filePath);
  for await (const chunk of stream) {
    hash.update(chunk as Buffer);
  }
  return hash.digest("hex");
}
