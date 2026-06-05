/**
 * Verbose failure diagnostics for install/upgrade operations.
 *
 * Collects cluster state, pod logs, Helm release status, and events
 * to produce a comprehensive diagnostic report on failure.
 *
 * @module services/installer/diagnostics
 */

import { execSync } from "node:child_process";
import type { InstallResult } from "./types.js";

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Generate a verbose diagnostic report for a failed install/upgrade.
 *
 * @returns A formatted string with diagnostic details.
 */
export function generateDiagnosticReport(
  result: InstallResult,
  namespace: string,
): string {
  const lines: string[] = [];
  const failedSteps = result.steps.filter((s) => !s.ok);

  lines.push("");
  lines.push("══════════════════════════════════════════════════");
  lines.push("  DIAGNOSTIC REPORT");
  lines.push("══════════════════════════════════════════════════");
  lines.push("");
  lines.push(`Overall: ${result.ok ? "SUCCESS" : "FAILED"}`);
  lines.push(`Version: ${result.version}`);
  lines.push(`Duration: ${(result.totalDurationMs / 1000).toFixed(1)}s`);
  lines.push(`Failed steps: ${failedSteps.length} / ${result.steps.length}`);
  lines.push("");

  // ── Failed step details ──────────────────────────────────
  for (const step of failedSteps) {
    lines.push(`── ${step.step} (${(step.durationMs / 1000).toFixed(1)}s) ──`);
    if (step.error) {
      lines.push(`  Error: ${step.error}`);
    }
    if (step.output) {
      lines.push("  Output:");
      for (const line of step.output.split("\n")) {
        lines.push(`    ${line}`);
      }
    }
    lines.push("");

    // Step-specific diagnostics
    if (step.step.startsWith("chart:")) {
      lines.push(...collectHelmDiagnostics(step.step, namespace));
    } else if (step.step === "registry") {
      lines.push(...collectRegistryDiagnostics(namespace));
    } else if (step.step.startsWith("image:")) {
      lines.push(...collectImageDiagnostics(namespace));
    } else if (step.step === "db-converge" || step.step === "db-wait") {
      lines.push(...collectDatabaseDiagnostics(namespace));
    }
  }

  // ── General cluster state ────────────────────────────────
  lines.push("── Cluster State ──");
  lines.push(...collectClusterState(namespace));

  lines.push("");
  lines.push("══════════════════════════════════════════════════");
  lines.push("  End of diagnostic report");
  lines.push("══════════════════════════════════════════════════");
  lines.push("");

  return lines.join("\n");
}

/**
 * Print a summary of all steps to the console.
 */
export function printStepSummary(result: InstallResult): void {
  const passed = result.steps.filter((s) => s.ok);
  const failed = result.steps.filter((s) => !s.ok);
  const skipped = result.steps.filter(
    (s) => s.ok && s.message?.includes("Skipped"),
  );

  console.log("");
  console.log(
    `  Steps: ${passed.length - skipped.length} passed, ${failed.length} failed, ${skipped.length} skipped`,
  );

  for (const step of result.steps) {
    const icon = step.ok
      ? step.message?.includes("Skipped")
        ? "⊘"
        : "✓"
      : "✗";
    const dur = `(${(step.durationMs / 1000).toFixed(1)}s)`;
    const detail = step.ok
      ? step.message ?? ""
      : step.error ?? "Unknown error";

    console.log(`  ${icon} ${step.step} ${dur} — ${detail}`);
  }
}

// ---------------------------------------------------------------------------
// Diagnostic collectors
// ---------------------------------------------------------------------------

function collectHelmDiagnostics(
  stepName: string,
  namespace: string,
): string[] {
  const lines: string[] = [];
  const releaseName = stepName.replace("chart:", "");

  lines.push("  Helm release status:");
  try {
    const status = execSync(
      `helm status ${releaseName} -n ${namespace} 2>&1 || true`,
      { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
    );
    lines.push(...status.split("\n").map((l) => `    ${l}`));
  } catch {
    lines.push("    (unable to retrieve)");
  }

  return lines;
}

function collectRegistryDiagnostics(namespace: string): string[] {
  const lines: string[] = [];

  lines.push("  Registry pods:");
  try {
    const pods = execSync(
      `kubectl get pods -n ${namespace} -l app.kubernetes.io/name=registry -o wide 2>&1 || true`,
      { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
    );
    lines.push(...pods.split("\n").map((l) => `    ${l}`));
  } catch {
    lines.push("    (no registry pods found)");
  }

  return lines;
}

function collectImageDiagnostics(_namespace: string): string[] {
  const lines: string[] = [];
  lines.push("  Docker images:");
  try {
    const images = execSync("docker images --format '{{.Repository}}:{{.Tag}}' 2>&1 | head -20 || true", {
      encoding: "utf-8",
      stdio: "pipe",
      timeout: 10_000,
    });
    lines.push(...images.split("\n").filter(Boolean).map((l) => `    ${l}`));
  } catch {
    lines.push("    (unable to list images)");
  }

  return lines;
}

function collectDatabaseDiagnostics(namespace: string): string[] {
  const lines: string[] = [];

  lines.push("  PostgreSQL pod status:");
  try {
    const pods = execSync(
      `kubectl get pods -n ${namespace} -l app.kubernetes.io/name=postgres -o wide 2>&1 || true`,
      { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
    );
    lines.push(...pods.split("\n").map((l) => `    ${l}`));
  } catch {
    lines.push("    (no postgres pods found)");
  }

  lines.push("  Recent PostgreSQL logs:");
  try {
    const logs = execSync(
      `kubectl logs -n ${namespace} -l app.kubernetes.io/name=postgres --tail=20 2>&1 || true`,
      { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
    );
    lines.push(...logs.split("\n").slice(-10).map((l) => `    ${l}`));
  } catch {
    lines.push("    (unable to retrieve logs)");
  }

  return lines;
}

function collectClusterState(namespace: string): string[] {
  const lines: string[] = [];

  try {
    const pods = execSync(
      `kubectl get pods -n ${namespace} -o wide 2>&1 || true`,
      { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
    );
    lines.push(...pods.split("\n").map((l) => `  ${l}`));
  } catch {
    lines.push("  (unable to list pods)");
  }

  lines.push("");
  lines.push("  Recent events:");
  try {
    const events = execSync(
      `kubectl get events -n ${namespace} --sort-by='.lastTimestamp' 2>&1 | tail -15 || true`,
      { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
    );
    lines.push(...events.split("\n").map((l) => `  ${l}`));
  } catch {
    lines.push("  (no events found)");
  }

  return lines;
}
