import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import type { ForgeConfig } from "@forge/shared";
import { validateForgeConfig } from "@forge/shared";
import { findUp } from "../utils/find-up.js";

export class ForgeConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ForgeConfigError";
  }
}

/**
 * Loads and validates `forge.yaml` from the specified directory.
 * If no directory is given, walks up the directory tree from cwd.
 *
 * @param dir - Optional directory to search from (defaults to cwd).
 * @returns The parsed and validated {@link ForgeConfig}.
 * @throws {ForgeConfigError} If the file is missing or invalid.
 */
export function loadForgeConfig(dir?: string): ForgeConfig {
  const configPath = findForgeConfig(dir);
  if (!configPath) {
    throw new ForgeConfigError(
      "No forge.yaml found. Run `forge init` to create one.",
    );
  }

  const raw = readFileSync(configPath, "utf-8");
  const parsed: unknown = parseYaml(raw);

  const result = validateForgeConfig(parsed);
  if (!result.valid) {
    const messages = result.errors
      .map((e) => `  [${e.code}] ${e.path}: ${e.message}`)
      .join("\n");
    throw new ForgeConfigError(
      `forge.yaml validation failed:\n${messages}`,
    );
  }

  return parsed as ForgeConfig;
}

/**
 * Writes a {@link ForgeConfig} to `forge.yaml` in the specified directory.
 *
 * @param config - The configuration to write.
 * @param dir    - Target directory (defaults to cwd).
 */
export function saveForgeConfig(config: ForgeConfig, dir?: string): void {
  const targetDir = dir ?? process.cwd();
  const configPath = join(targetDir, "forge.yaml");
  const yaml = stringifyYaml(config, { indent: 2 });
  writeFileSync(configPath, yaml, "utf-8");
}

/**
 * Searches upward from the given directory (or cwd) for a `forge.yaml` file.
 *
 * @param dir - Directory to start the search from.
 * @returns The full path to `forge.yaml`, or `null` if not found.
 */
export function findForgeConfig(dir?: string): string | null {
  const startDir = dir ?? process.cwd();
  return findUp("forge.yaml", startDir);
}

/**
 * Determines the project root directory by finding `forge.yaml`.
 *
 * @param dir - Directory to start the search from.
 * @returns The directory containing `forge.yaml`.
 * @throws {ForgeConfigError} If no forge.yaml is found.
 */
export function getProjectRoot(dir?: string): string {
  const configPath = findForgeConfig(dir);
  if (!configPath) {
    throw new ForgeConfigError(
      "No forge.yaml found. Run `forge init` to create one.",
    );
  }
  return dirname(configPath);
}
