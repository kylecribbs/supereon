/**
 * Container image loading for air-gapped environments.
 *
 * Loads images from `docker save` tarballs into the local container runtime,
 * then tags and pushes them to the target registry.
 *
 * @module services/installer/image-loader
 */

import { execSync } from "node:child_process";
import type { LoadedBundle } from "./bundle.js";
import { getImagePaths } from "./bundle.js";
import type { StepResult } from "./types.js";

export interface ImageLoaderOptions {
  /** Target registry URL (e.g. "localhost:30500"). Images are pushed here. */
  registryUrl: string;
  /** Registry namespace (e.g. "forge"). */
  registryNamespace: string;
  /** Verbose output. */
  verbose: boolean;
}

/**
 * Load all container images from the bundle into the container runtime
 * and push them to the target registry.
 *
 * @returns Per-step results for diagnostics.
 */
export async function loadAndPushImages(
  bundle: LoadedBundle,
  options: ImageLoaderOptions,
): Promise<StepResult[]> {
  const results: StepResult[] = [];

  for (const img of bundle.manifest.images) {
    const start = Date.now();
    const tarPath = getImagePaths(bundle)[
      bundle.manifest.images.indexOf(img)
    ]!;

    try {
      // 1. Load into local container runtime
      run(
        `docker load -i "${tarPath}"`,
        options.verbose,
      );

      // 2. Tag for the target registry
      const targetTag = `${options.registryUrl}/${options.registryNamespace}/${img.name}`;
      run(`docker tag "${img.name}" "${targetTag}"`, options.verbose);

      // 3. Push to the target registry
      run(`docker push "${targetTag}"`, options.verbose);

      results.push({
        step: `image:${img.name}`,
        ok: true,
        durationMs: Date.now() - start,
        message: `Loaded, tagged, and pushed ${img.name}`,
      });
    } catch (err) {
      results.push({
        step: `image:${img.name}`,
        ok: false,
        durationMs: Date.now() - start,
        error: (err as Error).message,
      });
    }
  }

  return results;
}

/**
 * Load images into the local container runtime only (no push).
 * Useful for Docker Desktop / single-node clusters where
 * the runtime pulls images locally.
 */
export async function loadImagesLocal(
  bundle: LoadedBundle,
  verbose: boolean,
): Promise<StepResult[]> {
  const results: StepResult[] = [];
  const imagePaths = getImagePaths(bundle);

  for (let i = 0; i < bundle.manifest.images.length; i++) {
    const img = bundle.manifest.images[i]!;
    const tarPath = imagePaths[i]!;
    const start = Date.now();

    try {
      run(`docker load -i "${tarPath}"`, verbose);

      results.push({
        step: `image:${img.name}`,
        ok: true,
        durationMs: Date.now() - start,
        message: `Loaded ${img.name} into local runtime`,
      });
    } catch (err) {
      results.push({
        step: `image:${img.name}`,
        ok: false,
        durationMs: Date.now() - start,
        error: (err as Error).message,
      });
    }
  }

  return results;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function run(cmd: string, verbose: boolean): string {
  try {
    return execSync(cmd, {
      encoding: "utf-8",
      stdio: verbose ? "inherit" : "pipe",
      timeout: 300_000,
    });
  } catch (err) {
    throw new Error(
      `Command failed: ${cmd}\n${(err as Error).message}`,
    );
  }
}
