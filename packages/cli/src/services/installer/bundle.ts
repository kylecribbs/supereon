/**
 * Offline bundle loading, extraction, and validation.
 *
 * @module services/installer/bundle
 */

import {
  createHash,
} from "node:crypto";
import {
  createReadStream,
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { execSync } from "node:child_process";
import type { BundleManifest } from "./types.js";

// ---------------------------------------------------------------------------
// Bundle layout constants
// ---------------------------------------------------------------------------

/**
 * Expected directory structure inside the extracted bundle:
 *
 *   forge-vX.Y.Z/
 *   ├── manifest.json
 *   ├── images/          — docker save tarballs
 *   ├── charts/          — packaged Helm charts
 *   ├── migrations/      — SQL convergence scripts
 *   ├── bin/             — forge CLI binary
 *   └── config/          — default values / templates
 */

const MANIFEST_FILE = "manifest.json";
const CHARTS_DIR = "charts";
const MIGRATIONS_DIR = "migrations";

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface LoadedBundle {
  /** Absolute path to the extracted bundle root (e.g. …/forge-v0.1.0/). */
  rootDir: string;
  /** Parsed manifest. */
  manifest: BundleManifest;
}

/**
 * Load and validate an offline bundle.
 *
 * Accepts either:
 * - A `.tar.gz` archive (extracts to a temp directory)
 * - An already-extracted bundle directory
 *
 * @param source — Path to `.tar.gz` or directory.
 * @returns The loaded bundle handle.
 */
export async function loadBundle(source: string): Promise<LoadedBundle> {
  const absSource = resolve(source);

  if (!existsSync(absSource)) {
    throw new Error(`Bundle not found: ${absSource}`);
  }

  let rootDir: string;

  if (statSync(absSource).isFile() && absSource.endsWith(".tar.gz")) {
    rootDir = await extractTarball(absSource);
  } else if (statSync(absSource).isDirectory()) {
    rootDir = absSource;
  } else {
    throw new Error(
      `Bundle source must be a .tar.gz file or a directory, got: ${absSource}`,
    );
  }

  // Locate manifest.json (may be inside a versioned subdirectory)
  const manifestPath = findManifest(rootDir);
  if (!manifestPath) {
    throw new Error(
      `manifest.json not found in bundle. Expected at ${join(rootDir, MANIFEST_FILE)} or a versioned subdirectory.`,
    );
  }

  // The actual bundle root is wherever manifest.json lives
  rootDir = resolve(manifestPath, "..");

  const raw = readFileSync(manifestPath, "utf-8");
  const manifest: BundleManifest = JSON.parse(raw);

  validateManifest(manifest);

  return { rootDir, manifest };
}

/**
 * Verify SHA-256 checksums for all images in the bundle.
 *
 * @returns An array of validation errors (empty if all pass).
 */
export async function verifyChecksums(
  bundle: LoadedBundle,
): Promise<string[]> {
  const errors: string[] = [];

  for (const img of bundle.manifest.images) {
    const filePath = join(bundle.rootDir, img.file);
    if (!existsSync(filePath)) {
      errors.push(`Image file missing: ${img.file}`);
      continue;
    }
    const actual = await sha256File(filePath);
    if (actual !== img.sha256) {
      errors.push(
        `Checksum mismatch for ${img.file}: expected ${img.sha256}, got ${actual}`,
      );
    }
  }

  return errors;
}

/**
 * Return absolute paths for all image tarballs in the bundle.
 */
export function getImagePaths(bundle: LoadedBundle): string[] {
  return bundle.manifest.images.map((img) =>
    join(bundle.rootDir, img.file),
  );
}

/**
 * Return absolute paths for all migration SQL files in the bundle.
 */
export function getMigrationPaths(bundle: LoadedBundle): string[] {
  const dir = join(bundle.rootDir, MIGRATIONS_DIR);
  if (!existsSync(dir)) return [];

  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => join(dir, f));
}

/**
 * Return absolute path for a named Helm chart in the bundle.
 */
export function getChartPath(bundle: LoadedBundle, chartName: string): string {
  return join(bundle.rootDir, CHARTS_DIR, chartName);
}

/**
 * Return the version string from the manifest.
 */
export function getBundleVersion(bundle: LoadedBundle): string {
  return bundle.manifest.version;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

async function extractTarball(tarballPath: string): Promise<string> {
  const tmpDir = join(
    process.env.TMPDIR ?? "/tmp",
    `forge-bundle-${Date.now()}`,
  );
  execSync(`mkdir -p "${tmpDir}"`);

  execSync(`tar -xzf "${tarballPath}" -C "${tmpDir}"`, {
    stdio: "pipe",
    timeout: 120_000,
  });

  return tmpDir;
}

function findManifest(dir: string): string | null {
  // Check direct
  const direct = join(dir, MANIFEST_FILE);
  if (existsSync(direct)) return direct;

  // Check single subdirectory (tar extraction often creates forge-vX.Y.Z/)
  const entries = readdirSync(dir);
  for (const entry of entries) {
    const candidate = join(dir, entry, MANIFEST_FILE);
    if (existsSync(candidate)) return candidate;
  }

  return null;
}

function validateManifest(manifest: BundleManifest): void {
  if (!manifest.version) {
    throw new Error("manifest.json missing required field: version");
  }
  if (!Array.isArray(manifest.images)) {
    throw new Error("manifest.json missing required field: images");
  }
  if (!Array.isArray(manifest.charts)) {
    throw new Error("manifest.json missing required field: charts");
  }
  if (!manifest.checksums?.tarball) {
    throw new Error("manifest.json missing required field: checksums.tarball");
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
