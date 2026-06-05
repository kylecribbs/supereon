/**
 * nginx-ingress controller auto-detection and deployment.
 *
 * @module services/installer/ingress
 */

import { execSync } from "node:child_process";
import type { StepResult } from "./types.js";

export interface IngressOptions {
  namespace: string;
  verbose: boolean;
}

/**
 * Auto-detect or deploy nginx-ingress in the cluster.
 *
 * Detection strategy:
 * 1. Check for an existing IngressClass named "nginx".
 * 2. Check for common nginx-ingress deployments in well-known namespaces.
 * 3. If neither found, install nginx-ingress via Helm (from the bundle or
 *    a pre-packaged chart in config/).
 *
 * @returns Step result with detection/deployment outcome.
 */
export async function ensureIngress(
  mode: "nginx" | "byo" | "none",
  options: IngressOptions,
): Promise<StepResult> {
  const start = Date.now();

  if (mode === "none") {
    return {
      step: "ingress",
      ok: true,
      durationMs: Date.now() - start,
      message: "Ingress disabled (mode=none)",
    };
  }

  if (mode === "byo") {
    return {
      step: "ingress",
      ok: true,
      durationMs: Date.now() - start,
      message: "Using BYO ingress controller",
    };
  }

  // Auto-detect nginx ingress
  if (detectNginxIngress()) {
    return {
      step: "ingress",
      ok: true,
      durationMs: Date.now() - start,
      message: "Detected existing nginx-ingress controller",
    };
  }

  // Deploy nginx-ingress
  try {
    deployNginxIngress(options);
    return {
      step: "ingress",
      ok: true,
      durationMs: Date.now() - start,
      message: "Deployed nginx-ingress controller",
    };
  } catch (err) {
    return {
      step: "ingress",
      ok: false,
      durationMs: Date.now() - start,
      error: `Failed to deploy nginx-ingress: ${(err as Error).message}`,
    };
  }
}

/**
 * Check if an nginx-ingress controller is already present.
 */
function detectNginxIngress(): boolean {
  // 1. Check for IngressClass
  try {
    const classes = execSync(
      `kubectl get ingressclass -o jsonpath='{.items[*].metadata.name}'`,
      { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
    ).trim();

    if (classes.split(/\s+/).some((c) => c === "nginx")) {
      return true;
    }
  } catch {
    // no ingress classes or kubectl failed
  }

  // 2. Check for nginx-ingress deployment in common namespaces
  const namespaces = ["ingress-nginx", "kube-system", "nginx-ingress"];
  for (const ns of namespaces) {
    try {
      const pods = execSync(
        `kubectl get deploy -n ${ns} -o jsonpath='{.items[?(@.spec.template.spec.containers[0].name=="controller")].metadata.name}'`,
        { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
      ).trim();

      if (pods) return true;
    } catch {
      // namespace doesn't exist or no matching deployments
    }
  }

  // 3. Check for Helm release
  for (const ns of namespaces) {
    try {
      const releases = execSync(
        `helm list -n ${ns} -q`,
        { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
      ).trim();

      if (releases.includes("ingress-nginx")) return true;
    } catch {
      // skip
    }
  }

  return false;
}

/**
 * Deploy nginx-ingress via Helm.
 * Uses the official ingress-nginx chart from the bundled config directory,
 * or falls back to adding the repo (only if not fully air-gapped).
 */
function deployNginxIngress(options: IngressOptions): void {
  // First try bundled chart
  try {
    execSync(
      [
        "helm",
        "upgrade",
        "ingress-nginx",
        "./config/ingress-nginx",
        "--install",
        "--namespace=ingress-nginx",
        "--create-namespace",
        "--set=controller.hostNetwork=true",
        "--set=controller.kind=DaemonSet",
        "--wait",
        "--timeout=180s",
      ].join(" "),
      {
        encoding: "utf-8",
        stdio: options.verbose ? "inherit" : "pipe",
        timeout: 200_000,
      },
    );
    return;
  } catch {
    // Bundled chart not available; try remote repo as fallback
  }

  // Fallback: install from official repo (may not work in air-gapped)
  execSync(
    [
      "helm",
      "repo",
      "add",
      "ingress-nginx",
      "https://kubernetes.github.io/ingress-nginx",
      "2>/dev/null || true",
    ].join(" "),
    { encoding: "utf-8", stdio: "pipe" },
  );

  execSync("helm repo update ingress-nginx", {
    encoding: "utf-8",
    stdio: "pipe",
  });

  execSync(
    [
      "helm",
      "upgrade",
      "ingress-nginx",
      "ingress-nginx/ingress-nginx",
      "--install",
      "--namespace=ingress-nginx",
      "--create-namespace",
      "--set=controller.hostNetwork=true",
      "--set=controller.kind=DaemonSet",
      "--wait",
      "--timeout=180s",
    ].join(" "),
    {
      encoding: "utf-8",
      stdio: options.verbose ? "inherit" : "pipe",
      timeout: 200_000,
    },
  );
}
