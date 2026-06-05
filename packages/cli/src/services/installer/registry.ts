/**
 * Container registry auto-detection and deployment.
 *
 * Auto-detects an existing registry in the cluster or deploys the bundled
 * lightweight registry chart (Docker Registry or Harbor).
 *
 * @module services/installer/registry
 */

import { execSync } from "node:child_process";
import type { StepResult } from "./types.js";
import type { LoadedBundle } from "./bundle.js";
import { getChartPath } from "./bundle.js";

export interface RegistryOptions {
  namespace: string;
  verbose: boolean;
  timeout: number;
}

/**
 * Auto-detect an existing container registry or deploy one.
 *
 * Detection strategy:
 * 1. Check for an existing Helm release named "registry" in the namespace.
 * 2. Check for any service with common registry labels.
 * 3. If neither found, deploy the bundled registry chart.
 *
 * @returns The registry URL and step result.
 */
export async function ensureRegistry(
  bundle: LoadedBundle,
  mode: "auto" | "deploy" | "existing",
  existingUrl: string,
  options: RegistryOptions,
): Promise<{ url: string; result: StepResult }> {
  const start = Date.now();

  // If BYO registry, just return the URL
  if (mode === "existing" && existingUrl) {
    return {
      url: existingUrl,
      result: {
        step: "registry",
        ok: true,
        durationMs: Date.now() - start,
        message: `Using existing registry: ${existingUrl}`,
      },
    };
  }

  // Auto-detect: check for existing Helm release
  if (mode === "auto") {
    const detected = detectRegistry(options.namespace);
    if (detected) {
      return {
        url: detected,
        result: {
          step: "registry",
          ok: true,
          durationMs: Date.now() - start,
          message: `Detected existing registry: ${detected}`,
        },
      };
    }
  }

  // Deploy the bundled registry chart
  const chartPath = getChartPath(bundle, "registry");
  const url = await deployRegistryChart(chartPath, options);

  return {
    url,
    result: {
      step: "registry",
      ok: true,
      durationMs: Date.now() - start,
      message: `Deployed registry: ${url}`,
    },
  };
}

/**
 * Detect an existing registry in the cluster.
 */
function detectRegistry(namespace: string): string | null {
  try {
    // Check for Helm release named "registry"
    const releases = execSync(
      `helm list -n ${namespace} -q -f "^registry$"`,
      { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
    ).trim();

    if (releases.includes("registry")) {
      // Get the service URL
      return getRegistryServiceUrl(namespace);
    }
  } catch {
    // helm not available or no releases
  }

  try {
    // Check for any registry service
    const svc = execSync(
      `kubectl get svc -n ${namespace} -l app.kubernetes.io/name=registry -o jsonpath='{.items[0].metadata.name}'`,
      { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
    ).trim();

    if (svc) {
      return getRegistryServiceUrl(namespace);
    }
  } catch {
    // no registry service found
  }

  return null;
}

function getRegistryServiceUrl(namespace: string): string {
  // Prefer NodePort or LoadBalancer for air-gapped access
  try {
    const nodePort = execSync(
      `kubectl get svc -n ${namespace} -l app.kubernetes.io/name=registry -o jsonpath='{.items[0].spec.ports[0].nodePort}'`,
      { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
    ).trim();

    if (nodePort) {
      // Use the first node IP
      const nodeIp = execSync(
        `kubectl get nodes -o jsonpath='{.items[0].status.addresses[0].address}'`,
        { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
      ).trim();
      return `${nodeIp}:${nodePort}`;
    }
  } catch {
    // fallback to ClusterIP
  }

  // Fallback: ClusterIP service name
  return `registry.${namespace}.svc.cluster.local:5000`;
}

async function deployRegistryChart(
  chartPath: string,
  options: RegistryOptions,
): Promise<string> {
  const timeoutSec = `${options.timeout}s`;

  const helmArgs = [
    "upgrade",
    "registry",
    chartPath,
    "--install",
    `--namespace=${options.namespace}`,
    "--create-namespace",
    "--set=service.type=NodePort",
    "--set=service.nodePort=30500",
    `--timeout=${timeoutSec}`,
    "--wait",
  ];

  execSync(`helm ${helmArgs.join(" ")}`, {
    encoding: "utf-8",
    stdio: options.verbose ? "inherit" : "pipe",
    timeout: options.timeout * 1000,
  });

  return getRegistryServiceUrl(options.namespace);
}
