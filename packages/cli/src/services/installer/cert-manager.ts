/**
 * cert-manager deployment with self-signed TLS.
 *
 * Bundles cert-manager and configures a self-signed ClusterIssuer for
 * automatic TLS certificate provisioning. Supports BYO certificates.
 *
 * @module services/installer/cert-manager
 */

import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import type { StepResult } from "./types.js";

export interface CertManagerOptions {
  namespace: string;
  /** TLS mode: self-signed | byo | none. */
  tlsMode: "self-signed" | "byo" | "none";
  /** Path to TLS cert file (BYO mode). */
  certFile: string;
  /** Path to TLS key file (BYO mode). */
  keyFile: string;
  /** Hostname for TLS certificates. */
  host: string;
  verbose: boolean;
  timeout: number;
}

/**
 * Ensure cert-manager is installed and configure TLS.
 *
 * @returns Step result.
 */
export async function ensureCertManager(
  options: CertManagerOptions,
): Promise<StepResult> {
  const start = Date.now();

  if (options.tlsMode === "none") {
    return {
      step: "cert-manager",
      ok: true,
      durationMs: Date.now() - start,
      message: "TLS disabled (mode=none)",
    };
  }

  // 1. Deploy cert-manager if not present
  try {
    await deployCertManager(options);
  } catch (err) {
    return {
      step: "cert-manager",
      ok: false,
      durationMs: Date.now() - start,
      error: `Failed to deploy cert-manager: ${(err as Error).message}`,
    };
  }

  // 2. Configure TLS based on mode
  try {
    if (options.tlsMode === "self-signed") {
      await configureSelfSigned(options);
    } else if (options.tlsMode === "byo") {
      await configureByoTls(options);
    }

    return {
      step: "cert-manager",
      ok: true,
      durationMs: Date.now() - start,
      message: `cert-manager configured with ${options.tlsMode} TLS`,
    };
  } catch (err) {
    return {
      step: "cert-manager",
      ok: false,
      durationMs: Date.now() - start,
      error: `cert-manager deployed but TLS configuration failed: ${(err as Error).message}`,
    };
  }
}

// ---------------------------------------------------------------------------
// cert-manager deployment
// ---------------------------------------------------------------------------

async function deployCertManager(options: CertManagerOptions): Promise<void> {
  // Check if already installed
  try {
    execSync(
      `kubectl get namespace cert-manager`,
      { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
    );

    const pods = execSync(
      `kubectl get pods -n cert-manager -l app.kubernetes.io/instance=cert-manager -o jsonpath='{.items[*].status.phase}'`,
      { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
    ).trim();

    if (pods.split(/\s+/).every((p) => p === "Running")) {
      return; // Already installed and running
    }
  } catch {
    // Not installed, proceed with installation
  }

  // Try bundled chart first
  const bundledChart = "./config/cert-manager";
  const chartSource = existsSync(bundledChart)
    ? bundledChart
    : "cert-manager/cert-manager";

  // Add repo if using remote chart
  if (!existsSync(bundledChart)) {
    try {
      execSync(
        "helm repo add cert-manager https://charts.jetstack.io 2>/dev/null || true",
        { encoding: "utf-8", stdio: "pipe" },
      );
      execSync("helm repo update cert-manager", {
        encoding: "utf-8",
        stdio: "pipe",
      });
    } catch {
      // Repo may already be added
    }
  }

  const helmArgs = [
    "upgrade",
    "cert-manager",
    chartSource,
    "--install",
    "--namespace=cert-manager",
    "--create-namespace",
    "--set=installCRDs=true",
    "--set=replicaCount=1",
    `--timeout=${options.timeout}s`,
    "--wait",
  ];

  execSync(`helm ${helmArgs.join(" ")}`, {
    encoding: "utf-8",
    stdio: options.verbose ? "inherit" : "pipe",
    timeout: options.timeout * 1000,
  });
}

// ---------------------------------------------------------------------------
// Self-signed TLS
// ---------------------------------------------------------------------------

async function configureSelfSigned(options: CertManagerOptions): Promise<void> {
  // Create a self-signed ClusterIssuer
  const issuerManifest = `
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: forge-selfsigned
spec:
  selfSigned: {}
`;

  applyManifest(issuerManifest, options.verbose);

  // Create a Certificate resource for the platform host
  const certManifest = `
apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: forge-tls
  namespace: ${options.namespace}
spec:
  secretName: forge-tls
  duration: 8760h
  renewBefore: 720h
  issuerRef:
    name: forge-selfsigned
    kind: ClusterIssuer
  dnsNames:
    - ${options.host}
    - forge.${options.namespace}.svc.cluster.local
`;

  applyManifest(certManifest, options.verbose);
}

// ---------------------------------------------------------------------------
// BYO TLS
// ---------------------------------------------------------------------------

async function configureByoTls(options: CertManagerOptions): Promise<void> {
  if (!options.certFile || !options.keyFile) {
    throw new Error(
      "BYO TLS mode requires both --tls-cert and --tls-key paths",
    );
  }

  if (!existsSync(options.certFile)) {
    throw new Error(`TLS certificate file not found: ${options.certFile}`);
  }

  if (!existsSync(options.keyFile)) {
    throw new Error(`TLS key file not found: ${options.keyFile}`);
  }

  const cert = readFileSync(options.certFile, "utf-8");
  const key = readFileSync(options.keyFile, "utf-8");

  // Create a TLS secret from the provided files
  const secretManifest = `
apiVersion: v1
kind: Secret
metadata:
  name: forge-tls
  namespace: ${options.namespace}
type: kubernetes.io/tls
data:
  tls.crt: ${Buffer.from(cert).toString("base64")}
  tls.key: ${Buffer.from(key).toString("base64")}
`;

  applyManifest(secretManifest, options.verbose);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function applyManifest(manifest: string, verbose: boolean): void {
  const cmd = `kubectl apply -f -`;
  execSync(cmd, {
    input: manifest,
    encoding: "utf-8",
    stdio: verbose ? "inherit" : "pipe",
    timeout: 30_000,
  });
}
