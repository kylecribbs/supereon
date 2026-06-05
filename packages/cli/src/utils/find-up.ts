import { existsSync } from "node:fs";
import { join, dirname, sep } from "node:path";

/**
 * Walks up the directory tree starting from `dir` to find a file named `filename`.
 *
 * @param filename - The name of the file to locate.
 * @param dir      - Directory to start searching from (defaults to cwd).
 * @returns The full path to the first matching file, or `null` if not found.
 */
export function findUp(filename: string, dir?: string): string | null {
  let current = dir ?? process.cwd();

  // Resolve to absolute path
  if (!current.startsWith(sep)) {
    current = join(process.cwd(), current);
  }

  while (true) {
    const candidate = join(current, filename);
    if (existsSync(candidate)) {
      return candidate;
    }

    const parent = dirname(current);
    if (parent === current) {
      // Reached the root
      return null;
    }
    current = parent;
  }
}
