/**
 * Workspace Git Service
 *
 * Manages git operations for workspace containers via the K8s exec API.
 * Provides commit, branch, diff, history, and rollback operations.
 */

import { getK8sClient } from "@/lib/k8s-client";
import { queryOne } from "@/lib/db";

// ── Types ──

export interface GitStatus {
  branch: string;
  ahead: number;
  behind: number;
  staged: number;
  unstaged: number;
  untracked: number;
  clean: boolean;
}

export interface GitCommit {
  sha: string;
  shortSha: string;
  author: string;
  email: string;
  date: string;
  message: string;
  refs?: string;
}

export interface GitDiff {
  path: string;
  status: "added" | "modified" | "deleted" | "renamed";
  additions: number;
  deletions: number;
  patch?: string;
}

export interface GitBranch {
  name: string;
  current: boolean;
  lastCommit: string;
  lastCommitDate: string;
}

// ── Helper ──

async function getWorkspaceExecContext(workspaceId: string) {
  const workspace = await queryOne<{
    id: string;
    k8s_namespace: string | null;
    container_pod: string | null;
    status: string;
  }>(
    "SELECT id, k8s_namespace, container_pod, status FROM forge_ui.workspaces WHERE id = $1",
    [workspaceId],
  );

  if (!workspace || workspace.status !== "running") {
    throw new Error("Workspace not available");
  }

  if (!workspace.k8s_namespace || !workspace.container_pod) {
    throw new Error("Workspace container not configured");
  }

  return {
    namespace: workspace.k8s_namespace,
    pod: workspace.container_pod,
  };
}

// ── Git Operations ──

/**
 * Get the current git status of a workspace.
 */
export async function getGitStatus(workspaceId: string): Promise<GitStatus> {
  const { namespace, pod } = await getWorkspaceExecContext(workspaceId);
  const k8s = getK8sClient();

  try {
    // Get branch
    const branchOutput = await k8s.execCommand(namespace, pod, "git rev-parse --abbrev-ref HEAD");
    const branch = branchOutput.trim();

    // Get ahead/behind
    let ahead = 0;
    let behind = 0;
    try {
      const trackingOutput = await k8s.execCommand(
        namespace, pod,
        `git rev-list --left-right --count HEAD...@{upstream} 2>/dev/null || echo "0 0"`,
      );
      const parts = trackingOutput.trim().split(/\s+/);
      ahead = parseInt(parts[0] ?? "0", 10);
      behind = parseInt(parts[1] ?? "0", 10);
    } catch {
      // No upstream configured
    }

    // Get porcelain status
    const statusOutput = await k8s.execCommand(namespace, pod, "git status --porcelain=v1");
    const lines = statusOutput.trim().split("\n").filter((l: string) => l.trim());

    let staged = 0;
    let unstaged = 0;
    let untracked = 0;

    for (const line of lines) {
      const x = line[0];
      const y = line[1];
      if (x === "?") {
        untracked++;
      } else {
        if (x !== " " && x !== "?") staged++;
        if (y !== " " && y !== "?") unstaged++;
      }
    }

    return {
      branch,
      ahead,
      behind,
      staged,
      unstaged,
      untracked,
      clean: lines.length === 0,
    };
  } catch (err) {
    throw new Error(`Failed to get git status: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Get git log (commit history).
 */
export async function getGitLog(
  workspaceId: string,
  maxCount = 50,
  branch?: string,
): Promise<GitCommit[]> {
  const { namespace, pod } = await getWorkspaceExecContext(workspaceId);
  const k8s = getK8sClient();

  const branchArg = branch ? ` ${branch}` : "";
  const output = await k8s.execCommand(
    namespace, pod,
    `git log --max-count=${maxCount} --format="%H|%h|%an|%ae|%aI|%s|%D"${branchArg}`,
  );

  return output
    .trim()
    .split("\n")
    .filter((line: string) => line.trim())
    .map((line: string) => {
      const parts = line.split("|");
      return {
        sha: parts[0] ?? "",
        shortSha: parts[1] ?? "",
        author: parts[2] ?? "",
        email: parts[3] ?? "",
        date: parts[4] ?? "",
        message: parts[5] ?? "",
        refs: parts[6] || undefined,
      };
    });
}

/**
 * Stage all changes and commit.
 */
export async function gitCommit(
  workspaceId: string,
  message: string,
  authorName?: string,
  authorEmail?: string,
): Promise<GitCommit> {
  const { namespace, pod } = await getWorkspaceExecContext(workspaceId);
  const k8s = getK8sClient();

  // Stage all changes
  await k8s.execCommand(namespace, pod, "git add -A");

  // Commit
  const authorArg = authorName && authorEmail
    ? `--author="${authorName} <${authorEmail}>"`
    : "";
  const escapedMessage = message.replace(/"/g, '\\"');
  await k8s.execCommand(
    namespace, pod,
    `git commit -m "${escapedMessage}" ${authorArg}`,
  );

  // Get the commit we just made
  const output = await k8s.execCommand(
    namespace, pod,
    `git log -1 --format="%H|%h|%an|%ae|%aI|%s"`,
  );

  const parts = output.trim().split("|");
  return {
    sha: parts[0] ?? "",
    shortSha: parts[1] ?? "",
    author: parts[2] ?? "",
    email: parts[3] ?? "",
    date: parts[4] ?? "",
    message: parts[5] ?? "",
  };
}

/**
 * Get the diff of uncommitted changes.
 */
export async function getGitDiff(workspaceId: string, cached = false): Promise<string> {
  const { namespace, pod } = await getWorkspaceExecContext(workspaceId);
  const k8s = getK8sClient();

  const flag = cached ? "--cached" : "";
  return k8s.execCommand(namespace, pod, `git diff ${flag}`);
}

/**
 * Get a list of changed files.
 */
export async function getGitChangedFiles(workspaceId: string): Promise<GitDiff[]> {
  const { namespace, pod } = await getWorkspaceExecContext(workspaceId);
  const k8s = getK8sClient();

  const output = await k8s.execCommand(
    namespace, pod,
    `git diff --stat --numstat HEAD`,
  );

  return output
    .trim()
    .split("\n")
    .filter((line: string) => line.trim())
    .map((line: string) => {
      const parts = line.split(/\s+/);
      return {
        path: parts[2] ?? parts[0] ?? "",
        status: "modified" as const,
        additions: parseInt(parts[0] ?? "0", 10) || 0,
        deletions: parseInt(parts[1] ?? "0", 10) || 0,
      };
    });
}

/**
 * List all branches.
 */
export async function getGitBranches(workspaceId: string): Promise<GitBranch[]> {
  const { namespace, pod } = await getWorkspaceExecContext(workspaceId);
  const k8s = getK8sClient();

  const output = await k8s.execCommand(
    namespace, pod,
    `git for-each-ref --format="%(refname:short)|%(HEAD)|%(subject)|%(creatordate:short)" refs/heads/`,
  );

  return output
    .trim()
    .split("\n")
    .filter((line: string) => line.trim())
    .map((line: string) => {
      const parts = line.split("|");
      return {
        name: parts[0] ?? "",
        current: parts[1] === "*",
        lastCommit: parts[2] ?? "",
        lastCommitDate: parts[3] ?? "",
      };
    });
}

/**
 * Create a new branch.
 */
export async function createBranch(
  workspaceId: string,
  branchName: string,
): Promise<void> {
  const { namespace, pod } = await getWorkspaceExecContext(workspaceId);
  const k8s = getK8sClient();
  const escapedName = branchName.replace(/"/g, "");
  await k8s.execCommand(namespace, pod, `git checkout -b "${escapedName}"`);
}

/**
 * Switch to an existing branch.
 */
export async function switchBranch(
  workspaceId: string,
  branchName: string,
): Promise<void> {
  const { namespace, pod } = await getWorkspaceExecContext(workspaceId);
  const k8s = getK8sClient();
  const escapedName = branchName.replace(/"/g, "");
  await k8s.execCommand(namespace, pod, `git checkout "${escapedName}"`);
}

/**
 * Delete a branch.
 */
export async function deleteBranch(
  workspaceId: string,
  branchName: string,
): Promise<void> {
  const { namespace, pod } = await getWorkspaceExecContext(workspaceId);
  const k8s = getK8sClient();
  const escapedName = branchName.replace(/"/g, "");
  await k8s.execCommand(namespace, pod, `git branch -d "${escapedName}"`);
}

/**
 * Push to remote.
 */
export async function gitPush(
  workspaceId: string,
  remote = "origin",
  branch?: string,
): Promise<string> {
  const { namespace, pod } = await getWorkspaceExecContext(workspaceId);
  const k8s = getK8sClient();
  const branchArg = branch ? ` ${branch}` : "";
  return k8s.execCommand(namespace, pod, `git push ${remote}${branchArg}`);
}

/**
 * Pull from remote.
 */
export async function gitPull(
  workspaceId: string,
  remote = "origin",
  branch?: string,
): Promise<string> {
  const { namespace, pod } = await getWorkspaceExecContext(workspaceId);
  const k8s = getK8sClient();
  const branchArg = branch ? ` ${remote}/${branch}` : "";
  return k8s.execCommand(namespace, pod, `git pull${branchArg}`);
}

/**
 * Revert to a specific commit.
 */
export async function gitRevert(
  workspaceId: string,
  commitSha: string,
): Promise<void> {
  const { namespace, pod } = await getWorkspaceExecContext(workspaceId);
  const k8s = getK8sClient();

  // Hard reset to the commit
  await k8s.execCommand(namespace, pod, `git reset --hard ${commitSha}`);
  // Clean untracked files
  await k8s.execCommand(namespace, pod, "git clean -fd");
}
