/**
 * Helm chart installer with --skip component support.
 *
 * Installs all (or selected) Helm charts from the offline bundle in the
 * correct dependency order.  Idempotent — uses `helm upgrade --install`.
 *
 * @module services/installer/helm-installer
 */

import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import type { LoadedBundle } from "./bundle.js";
import { getChartPath } from "./bundle.js";
import type {
  ComponentsConfig,
  ComponentName,
  StepResult,
} from "./types.js";

// ---------------------------------------------------------------------------
// Chart installation order (dependencies first)
// ---------------------------------------------------------------------------

const CHART_ORDER: ComponentName[] = [
  "registry",
  "vault",
  "monitoring",
  "opaPolicies",
  "postgres",
  "modelProxy",
  "gatewayApi",
  "forgeUi",
  "workspaceAgent",
];

/** Map from ComponentName key → Helm chart directory name. */
const CHART_DIR_MAP: Record<ComponentName, string> = {
  registry: "registry",
  vault: "vault",
  monitoring: "monitoring",
  opaPolicies: "opa-policies",
  postgres: "postgres",
  modelProxy: "model-proxy",
  gatewayApi: "gateway-api",
  forgeUi: "forge-ui",
  workspaceAgent: "workspace-agent",
};

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export interface HelmInstallOptions {
  namespace: string;
  components: ComponentsConfig;
  /** Override image registry for air-gapped (e.g. "localhost:30500/forge"). */
  imageRegistry: string;
  /** Database URL for services that need it. */
  databaseUrl: string;
  /** TLS secret name (if TLS is enabled). */
  tlsSecretName: string;
  /** Ingress hostname. */
  ingressHost: string;
  verbose: boolean;
  timeout: number;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Install all enabled Helm charts from the bundle.
 *
 * @returns Per-chart step results for diagnostics.
 */
export async function installCharts(
  bundle: LoadedBundle,
  options: HelmInstallOptions,
): Promise<StepResult[]> {
  const results: StepResult[] = [];

  // Ensure namespace exists
  ensureNamespace(options.namespace, options.verbose);

  for (const component of CHART_ORDER) {
    if (!options.components[component]) {
      results.push({
        step: `chart:${component}`,
        ok: true,
        durationMs: 0,
        message: `Skipped (disabled)`,
      });
      continue;
    }

    const chartDir = CHART_DIR_MAP[component];
    const chartPath = getChartPath(bundle, chartDir);

    if (!existsSync(chartPath)) {
      results.push({
        step: `chart:${component}`,
        ok: false,
        durationMs: 0,
        error: `Chart directory not found: ${chartPath}`,
      });
      continue;
    }

    const start = Date.now();

    try {
      const values = buildHelmValues(component, options);
      installSingleChart(chartDir, chartPath, options.namespace, values, options);
      results.push({
        step: `chart:${component}`,
        ok: true,
        durationMs: Date.now() - start,
        message: `Installed ${chartDir}`,
      });
    } catch (err) {
      results.push({
        step: `chart:${component}`,
        ok: false,
        durationMs: Date.now() - start,
        error: (err as Error).message,
      });
    }
  }

  return results;
}

/**
 * Upgrade all enabled Helm charts (image swaps primarily).
 */
export async function upgradeCharts(
  bundle: LoadedBundle,
  options: HelmInstallOptions,
): Promise<StepResult[]> {
  // Upgrade uses the same logic as install (helm upgrade --install is idempotent)
  return installCharts(bundle, options);
}

// ---------------------------------------------------------------------------
// Internal
// ---------------------------------------------------------------------------

function ensureNamespace(namespace: string, verbose: boolean): void {
  try {
    execSync(
      `kubectl create namespace "${namespace}" --dry-run=client -o yaml | kubectl apply -f -`,
      { encoding: "utf-8", stdio: verbose ? "inherit" : "pipe", timeout: 30_000 },
    );
  } catch {
    // Namespace may already exist; that's fine
  }
}

function buildHelmValues(
  component: ComponentName,
  options: HelmInstallOptions,
): string[] {
  const vals: string[] = [];

  // Common: set image pull policy and registry
  vals.push("--set=image.pullPolicy=IfNotPresent");

  if (options.imageRegistry) {
    vals.push(`--set=global.imageRegistry=${options.imageRegistry}`);
  }

  // Component-specific values
  switch (component) {
    case "postgres": {
      vals.push("--set=monitoring.enabled=false");
      break;
    }
    case "forgeUi": {
      if (options.databaseUrl) {
        vals.push(`--set=env.DATABASE_URL=${options.databaseUrl}`);
      }
      vals.push("--set=env.JWT_SECRET=forge-jwt-secret-change-me");
      vals.push("--set=env.ADMIN_PASSWORD=admin");
      vals.push("--set=networkPolicy.enabled=false");
      if (options.tlsSecretName) {
        vals.push(`--set=ingress.tls.secretName=${options.tlsSecretName}`);
        vals.push(`--set=ingress.tls.enabled=true`);
      }
      if (options.ingressHost) {
        vals.push(`--set=ingress.host=${options.ingressHost}`);
      }
      break;
    }
    case "modelProxy": {
      vals.push("--set=image.pullPolicy=IfNotPresent");
      break;
    }
    case "gatewayApi": {
      vals.push("--set=image.pullPolicy=IfNotPresent");
      break;
    }
    case "monitoring": {
      vals.push("--set=enabled=true");
      break;
    }
  }

  return vals;
}

function installSingleChart(
  releaseName: string,
  chartPath: string,
  namespace: string,
  values: string[],
  options: HelmInstallOptions,
): void {
  const helmArgs = [
    "upgrade",
    releaseName,
    chartPath,
    "--install",
    `--namespace=${namespace}`,
    `--timeout=${options.timeout}s`,
    "--wait",
    ...values,
  ];

  execSync(`helm ${helmArgs.join(" ")}`, {
    encoding: "utf-8",
    stdio: options.verbose ? "inherit" : "pipe",
    timeout: options.timeout * 1000,
  });
}
