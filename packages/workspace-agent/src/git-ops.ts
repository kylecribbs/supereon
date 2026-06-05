import path from "node:path";
import { execSync } from "node:child_process";

// ── Types ──

export interface GitStatusResult {
  isRepo: boolean;
  branch: string;
  clean: boolean;
  staged: string[];
  unstaged: string[];
  untracked: string[];
  summary: string;
}

export interface GitDiffParams {
  file?: string;
  staged?: boolean;
}

export interface GitDiffResult {
  diff: string;
  truncated: boolean;
  summary: string;
}

export interface GitLogParams {
  limit?: number;
  file?: string;
}

export interface GitLogEntry {
  hash: string;
  author: string;
  date: string;
  message: string;
}

export interface GitLogResult {
  commits: GitLogEntry[];
  total: number;
}

// ── Constants ──

const MAX_DIFF_SIZE = 50_000;
const MAX_LOG_LIMIT = 50;

// ── Helpers ──

function runGit(
  workspacePath: string,
  args: string,
): { stdout: string; exitCode: number } {
  try {
    const stdout = execSync(`git ${args}`, {
      cwd: workspacePath,
      encoding: "utf-8",
      timeout: 30_000,
      maxBuffer: 10 * 1024 * 1024,
    });
    return { stdout: stdout.trim(), exitCode: 0 };
  } catch (err: unknown) {
    const error = err as { status?: number; stdout?: string };
    return {
      stdout: (error.stdout ?? "").trim(),
      exitCode: error.status ?? 1,
    };
  }
}

function validateFilePath(workspacePath: string, file?: string): void {
  if (!file) return;
  const resolved = path.resolve(workspacePath, file);
  if (!resolved.startsWith(workspacePath)) {
    throw new Error("Path traversal detected");
  }
}

// ── Git Status ──

export function gitStatus(workspacePath: string): GitStatusResult {
  // Check if inside a git repo
  const repoCheck = runGit(workspacePath, "rev-parse --is-inside-work-tree");
  if (repoCheck.exitCode !== 0 || repoCheck.stdout !== "true") {
    return {
      isRepo: false,
      branch: "",
      clean: true,
      staged: [],
      unstaged: [],
      untracked: [],
      summary: "Not a git repository",
    };
  }

  // Get branch name
  const branchResult = runGit(workspacePath, "branch --show-current");
  const branch = branchResult.exitCode === 0 && branchResult.stdout
    ? branchResult.stdout
    : "HEAD (detached)";

  // Get porcelain status
  const statusResult = runGit(
    workspacePath,
    "status --porcelain=v2",
  );

  const staged: string[] = [];
  const unstaged: string[] = [];
  const untracked: string[] = [];

  if (statusResult.exitCode === 0 && statusResult.stdout) {
    for (const line of statusResult.stdout.split("\n")) {
      if (!line.trim()) continue;

      // Porcelain v2 format:
      // 1 <XY> <sub> <mH> <mI> <mW> <hH> <hI> <path>
      // ? <path>  (untracked)
      if (line.startsWith("1 ")) {
        const parts = line.split(" ");
        const xy = parts[1] ?? "";
        const filePath = parts.slice(8).join(" ");

        if (!filePath || !xy) continue;

        // X = index status, Y = worktree status
        const indexStatus = xy[0] ?? "";
        const wtStatus = xy[1] ?? "";

        if (indexStatus !== "." && indexStatus !== "?") {
          staged.push(filePath);
        }
        if (wtStatus !== "." && wtStatus !== "?") {
          unstaged.push(filePath);
        }
      } else if (line.startsWith("? ")) {
        untracked.push(line.slice(2));
      }
    }
  }

  const clean = staged.length === 0 && unstaged.length === 0 && untracked.length === 0;

  // Build summary
  const parts: string[] = [`On branch ${branch}`];
  if (staged.length > 0) parts.push(`${staged.length} staged`);
  if (unstaged.length > 0) parts.push(`${unstaged.length} modified`);
  if (untracked.length > 0) parts.push(`${untracked.length} untracked`);
  if (clean) parts.push("working tree clean");

  return {
    isRepo: true,
    branch,
    clean,
    staged,
    unstaged,
    untracked,
    summary: parts.join(", "),
  };
}

// ── Git Diff ──

export function gitDiff(
  workspacePath: string,
  params: GitDiffParams,
): GitDiffResult {
  validateFilePath(workspacePath, params.file);

  const args: string[] = ["diff"];
  if (params.staged) args.push("--staged");
  if (params.file) args.push("--", params.file);

  const result = runGit(workspacePath, args.join(" "));

  if (result.exitCode !== 0 && !result.stdout) {
    return {
      diff: "",
      truncated: false,
      summary: "Failed to get diff",
    };
  }

  let diff = result.stdout;
  let truncated = false;
  let summary = "";

  if (diff.length > MAX_DIFF_SIZE) {
    truncated = true;
    summary = "Output truncated. Use file parameter to request a specific file.";
    diff = diff.slice(0, MAX_DIFF_SIZE);
  }

  return { diff, truncated, summary };
}

// ── Git Log ──

export function gitLog(
  workspacePath: string,
  params: GitLogParams,
): GitLogResult {
  validateFilePath(workspacePath, params.file);

  const limit = Math.min(params.limit ?? 10, MAX_LOG_LIMIT);

  const args: string[] = [
    `log --format="%h|%an|%aI|%s"`,
    `-n ${limit}`,
  ];
  if (params.file) args.push("--", params.file);

  const result = runGit(workspacePath, args.join(" "));

  if (result.exitCode !== 0 || !result.stdout) {
    return { commits: [], total: 0 };
  }

  const commits: GitLogEntry[] = result.stdout
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      // Remove surrounding quotes from format
      const clean = line.replace(/^"|"$/g, "");
      const parts = clean.split("|");
      return {
        hash: parts[0] ?? "",
        author: parts[1] ?? "",
        date: parts[2] ?? "",
        message: parts.slice(3).join("|"),
      };
    });

  return { commits, total: commits.length };
}
