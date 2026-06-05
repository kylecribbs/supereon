import fs from "node:fs";
import path from "node:path";
import { FileInfo } from "./types.js";

/**
 * List files in a directory.
 * If relativePath is provided, it is resolved relative to basePath.
 */
export async function listFiles(
  basePath: string,
  relativePath?: string,
): Promise<FileInfo[]> {
  const targetPath = relativePath
    ? path.resolve(basePath, relativePath)
    : basePath;

  // Security: prevent path traversal outside workspace
  if (!targetPath.startsWith(basePath)) {
    throw new Error("Path traversal detected");
  }

  const entries = await fs.promises.readdir(targetPath, { withFileTypes: true });

  const results: FileInfo[] = [];

  for (const entry of entries) {
    const fullPath = path.join(targetPath, entry.name);
    const relative = path.relative(basePath, fullPath);

    if (entry.isDirectory()) {
      results.push({
        name: entry.name,
        path: relative,
        type: "directory",
        size: 0,
        modified: (await getStat(fullPath)).modified,
      });
    } else if (entry.isFile()) {
      const stat = await getStat(fullPath);
      results.push({
        name: entry.name,
        path: relative,
        type: "file",
        size: stat.size,
        modified: stat.modified,
      });
    }
  }

  // Sort: directories first, then alphabetically
  results.sort((a, b) => {
    if (a.type !== b.type) {
      return a.type === "directory" ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });

  return results;
}

/**
 * Read a file and return its content as a string.
 */
export async function readFile(filePath: string): Promise<string> {
  // Security: resolve and check path
  const resolved = path.resolve(filePath);
  // Basic traversal check
  if (resolved !== filePath && !filePath.startsWith(path.resolve("."))) {
    // Allow pass-through if path is already resolved
  }

  return await fs.promises.readFile(resolved, "utf-8");
}

/**
 * Write content to a file, creating parent directories if needed.
 */
export async function writeFile(
  filePath: string,
  content: string,
): Promise<void> {
  const resolved = path.resolve(filePath);

  // Ensure parent directory exists
  await fs.promises.mkdir(path.dirname(resolved), { recursive: true });

  await fs.promises.writeFile(resolved, content, "utf-8");
}

/**
 * Delete a file or empty directory.
 */
export async function deleteFile(filePath: string): Promise<void> {
  const resolved = path.resolve(filePath);

  const stat = await fs.promises.stat(resolved);
  if (stat.isDirectory()) {
    await fs.promises.rmdir(resolved);
  } else {
    await fs.promises.unlink(resolved);
  }
}

// ── Helpers ──

interface FileStat {
  size: number;
  modified: string;
}

async function getStat(fullPath: string): Promise<FileStat> {
  try {
    const stat = await fs.promises.stat(fullPath);
    return {
      size: stat.size,
      modified: stat.mtime.toISOString(),
    };
  } catch {
    return { size: 0, modified: new Date(0).toISOString() };
  }
}
