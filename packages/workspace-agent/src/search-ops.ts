import path from "node:path";
import fs from "node:fs";
import { execSync } from "node:child_process";

// ── Types ──

export interface GrepParams {
  pattern: string;
  path?: string;
  include?: string;
  maxResults?: number;
}

export interface GrepResult {
  file: string;
  line: number;
  content: string;
}

export interface FindParams {
  query?: string;
  glob?: string;
  path?: string;
  maxResults?: number;
}

export interface FindResult {
  path: string;
  type: "file" | "directory";
  size: number;
}

// ── Constants ──

const EXCLUDED_DIRS = new Set([
  ".git",
  "node_modules",
  ".next",
  "dist",
  "build",
  "coverage",
  ".turbo",
  ".cache",
]);

const MAX_PATTERN_LENGTH = 500;

// ── Helpers ──

function resolveSearchPath(workspacePath: string, subPath?: string): string {
  const resolved = subPath
    ? path.resolve(workspacePath, subPath)
    : workspacePath;

  if (!resolved.startsWith(workspacePath)) {
    throw new Error("Path traversal detected");
  }

  return resolved;
}

function isRgAvailable(): boolean {
  try {
    execSync("which rg", { encoding: "utf-8", stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

function matchGlob(filename: string, glob: string): boolean {
  // Simple glob matching: supports *, **, and ?
  const regexStr = glob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, "{{GLOBSTAR}}")
    .replace(/\*/g, "[^/]*")
    .replace(/\?/g, "[^/]")
    .replace(/\{\{GLOBSTAR\}\}/g, ".*");
  return new RegExp(`^${regexStr}$`).test(filename);
}

// ── Grep ──

export function grepFiles(
  workspacePath: string,
  params: GrepParams,
): { results: GrepResult[]; total: number; truncated: boolean } {
  if (params.pattern.length > MAX_PATTERN_LENGTH) {
    throw new Error(`Pattern too long (max ${MAX_PATTERN_LENGTH} characters)`);
  }

  const maxResults = Math.min(params.maxResults ?? 50, 200);
  const searchPath = resolveSearchPath(workspacePath, params.path);

  if (!fs.existsSync(searchPath)) {
    return { results: [], total: 0, truncated: false };
  }

  // Emit one --glob flag per excluded directory
  const excludeGlobFlags = Array.from(EXCLUDED_DIRS)
    .map((d) => `--glob '!${d}'`)
    .join(" ");

  // Try ripgrep first
  if (isRgAvailable()) {
    return grepWithRg(workspacePath, searchPath, params, maxResults, excludeGlobFlags);
  }

  // Fallback to Node.js
  return grepWithNode(workspacePath, searchPath, params, maxResults);
}

function grepWithRg(
  workspacePath: string,
  searchPath: string,
  params: GrepParams,
  maxResults: number,
  excludeGlobFlags: string,
): { results: GrepResult[]; total: number; truncated: boolean } {
  const rgArgs = [
    "--no-heading",
    "--line-number",
    `--max-count=${maxResults}`,
    excludeGlobFlags,
  ];

  if (params.include) {
    rgArgs.push(`--glob=${params.include}`);
  }

  // Escape the pattern for shell safety
  const escapedPattern = params.pattern.replace(/'/g, "'\\''");
  rgArgs.push(escapedPattern, searchPath);

  try {
    const output = execSync(`rg ${rgArgs.join(" ")}`, {
      encoding: "utf-8",
      maxBuffer: 10 * 1024 * 1024,
      timeout: 30000,
    });

    const results: GrepResult[] = [];
    const lines = output.trim().split("\n").filter(Boolean);

    for (const line of lines.slice(0, maxResults)) {
      // rg output: /path/to/file:42:content
      const colonIdx = line.indexOf(":");
      const secondColonIdx = line.indexOf(":", colonIdx + 1);
      if (colonIdx === -1 || secondColonIdx === -1) continue;

      const filePath = line.slice(0, colonIdx);
      const lineNum = parseInt(line.slice(colonIdx + 1, secondColonIdx), 10);
      const content = line.slice(secondColonIdx + 1).trim();

      results.push({
        file: path.relative(workspacePath, filePath),
        line: lineNum,
        content,
      });
    }

    const truncated = lines.length >= maxResults;
    return { results, total: results.length, truncated };
  } catch (err: unknown) {
    // rg returns exit code 1 when no matches found — not an error
    const error = err as { status?: number };
    if (error.status === 1) {
      return { results: [], total: 0, truncated: false };
    }
    // Fall through to Node.js fallback on other errors
    return grepWithNode(workspacePath, searchPath, params, maxResults);
  }
}

function grepWithNode(
  workspacePath: string,
  searchPath: string,
  params: GrepParams,
  maxResults: number,
): { results: GrepResult[]; total: number; truncated: boolean } {
  const results: GrepResult[] = [];
  let regex: RegExp | null = null;

  try {
    regex = new RegExp(params.pattern, "i");
  } catch {
    // If regex is invalid, fall back to substring match
    regex = null;
  }

  function walk(dir: string): void {
    if (results.length >= maxResults) return;

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (results.length >= maxResults) break;
      if (EXCLUDED_DIRS.has(entry.name)) continue;

      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        // Apply include filter
        if (params.include && !matchGlob(entry.name, params.include)) {
          continue;
        }

        try {
          const content = fs.readFileSync(fullPath, "utf-8");
          const lines = content.split("\n");

          for (let i = 0; i < lines.length; i++) {
            if (results.length >= maxResults) break;

            const lineContent = lines[i] ?? "";
            const matches = regex
              ? regex.test(lineContent)
              : lineContent.includes(params.pattern);

            if (matches) {
              results.push({
                file: path.relative(workspacePath, fullPath),
                line: i + 1,
                content: lineContent.trim().slice(0, 500),
              });
            }
          }
        } catch {
          // Skip unreadable files (binary, permissions, etc.)
        }
      }
    }
  }

  walk(searchPath);
  const truncated = results.length >= maxResults;
  return { results, total: results.length, truncated };
}

// ── Find Files ──

export function findFiles(
  workspacePath: string,
  params: FindParams,
): { results: FindResult[]; total: number; truncated: boolean } {
  const maxResults = Math.min(params.maxResults ?? 100, 500);
  const searchPath = resolveSearchPath(workspacePath, params.path);

  if (!fs.existsSync(searchPath)) {
    return { results: [], total: 0, truncated: false };
  }

  const results: FindResult[] = [];

  function walk(dir: string): void {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (results.length >= maxResults) break;
      if (EXCLUDED_DIRS.has(entry.name)) continue;

      const fullPath = path.join(dir, entry.name);
      const relativePath = path.relative(workspacePath, fullPath);

      if (entry.isDirectory()) {
        // Check if directory name matches
        const nameMatches =
          (!params.query || entry.name.toLowerCase().includes(params.query.toLowerCase())) &&
          (!params.glob || matchGlob(entry.name, params.glob));

        if (nameMatches) {
          results.push({
            path: relativePath,
            type: "directory",
            size: 0,
          });
        }

        walk(fullPath);
      } else if (entry.isFile()) {
        const nameMatches =
          (!params.query || entry.name.toLowerCase().includes(params.query.toLowerCase())) &&
          (!params.glob || matchGlob(relativePath, params.glob) || matchGlob(entry.name, params.glob));

        if (nameMatches) {
          let size = 0;
          try {
            size = fs.statSync(fullPath).size;
          } catch {
            // ignore
          }

          results.push({
            path: relativePath,
            type: "file",
            size,
          });
        }
      }
    }
  }

  walk(searchPath);

  // Sort by modification time (newest first)
  results.sort((a, b) => {
    try {
      const statA = fs.statSync(path.resolve(workspacePath, a.path));
      const statB = fs.statSync(path.resolve(workspacePath, b.path));
      return statB.mtimeMs - statA.mtimeMs;
    } catch {
      return 0;
    }
  });

  const truncated = results.length >= maxResults;
  return { results: results.slice(0, maxResults), total: results.length, truncated };
}
