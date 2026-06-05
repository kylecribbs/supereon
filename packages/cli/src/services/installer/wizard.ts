/**
 * Interactive configuration wizard for first-time `forge install`.
 *
 * Prompts the user for cluster, networking, database, and component
 * configuration.  Results are persisted to `forge-config.yaml`.
 *
 * @module services/installer/wizard
 */

import inquirer from "inquirer";
import { execSync } from "node:child_process";
import {
  type ForgePlatformConfig,
  type ComponentName,
  blankPlatformConfig,
  allComponentsEnabled,
} from "./types.js";

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Run the interactive configuration wizard.
 *
 * @returns A fully populated `ForgePlatformConfig`.
 */
export async function runWizard(
  existingConfig?: ForgePlatformConfig,
): Promise<ForgePlatformConfig> {
  console.log("\n🔧  SecureAI Forge — Installation Wizard\n");
  console.log("This wizard will configure your air-gapped Forge deployment.\n");

  const config = existingConfig ?? blankPlatformConfig();

  // ── Cluster ────────────────────────────────────────────────
  const cluster = await promptCluster(config);
  config.cluster = cluster;

  // ── Ingress ────────────────────────────────────────────────
  const ingress = await promptIngress(config);
  config.ingress = ingress;

  // ── TLS ────────────────────────────────────────────────────
  const tls = await promptTls(config);
  config.tls = tls;

  // ── Registry ───────────────────────────────────────────────
  const registry = await promptRegistry(config);
  config.registry = registry;

  // ── PostgreSQL ─────────────────────────────────────────────
  const postgres = await promptPostgres(config);
  config.postgres = postgres;

  // ── Components ─────────────────────────────────────────────
  const components = await promptComponents(config);
  config.components = components;

  return config;
}

// ---------------------------------------------------------------------------
// Prompt sections
// ---------------------------------------------------------------------------

async function promptCluster(
  config: ForgePlatformConfig,
): Promise<ForgePlatformConfig["cluster"]> {
  const currentContext = getCurrentContext();

  const { context, namespace } = await inquirer.prompt<{
    context: string;
    namespace: string;
  }>([
    {
      type: "input",
      name: "context",
      message: "Kubectl context (leave empty for current):",
      default: config.cluster.context || currentContext || "",
    },
    {
      type: "input",
      name: "namespace",
      message: "Platform namespace:",
      default: config.cluster.namespace || "forge-platform",
    },
  ]);

  return {
    context: context || currentContext,
    namespace,
  };
}

async function promptIngress(
  config: ForgePlatformConfig,
): Promise<ForgePlatformConfig["ingress"]> {
  const { type, host } = await inquirer.prompt<{
    type: "nginx" | "byo" | "none";
    host: string;
  }>([
    {
      type: "list",
      name: "type",
      message: "Ingress controller:",
      choices: [
        { name: "nginx — Auto-detect or deploy nginx-ingress (Recommended)", value: "nginx" },
        { name: "byo — I have my own ingress controller", value: "byo" },
        { name: "none — No ingress (port-forward only)", value: "none" },
      ],
      default: config.ingress.type,
    },
    {
      type: "input",
      name: "host",
      message: "Platform hostname:",
      default: config.ingress.host || "forge.local",
      when: (ans: Record<string, any>) => ans.type !== "none",
    },
  ]);

  return { type, host: host || "forge.local" };
}

async function promptTls(
  config: ForgePlatformConfig,
): Promise<ForgePlatformConfig["tls"]> {
  const { mode, cert, key } = await inquirer.prompt<{
    mode: "self-signed" | "byo" | "none";
    cert: string;
    key: string;
  }>([
    {
      type: "list",
      name: "mode",
      message: "TLS certificate mode:",
      choices: [
        { name: "self-signed — Auto-generate with cert-manager (Recommended)", value: "self-signed" },
        { name: "byo — I have my own TLS certificate", value: "byo" },
        { name: "none — No TLS (HTTP only)", value: "none" },
      ],
      default: config.tls.mode,
    },
    {
      type: "input",
      name: "cert",
      message: "Path to TLS certificate file:",
      default: config.tls.cert,
      when: (ans: Record<string, any>) => ans.mode === "byo",
    },
    {
      type: "input",
      name: "key",
      message: "Path to TLS private key file:",
      default: config.tls.key,
      when: (ans: Record<string, any>) => ans.mode === "byo",
    },
  ]);

  return { mode, cert: cert || "", key: key || "" };
}

async function promptRegistry(
  config: ForgePlatformConfig,
): Promise<ForgePlatformConfig["registry"]> {
  const { mode, url, registryNamespace } = await inquirer.prompt<{
    mode: "auto" | "deploy" | "existing";
    url: string;
    registryNamespace: string;
  }>([
    {
      type: "list",
      name: "mode",
      message: "Container registry:",
      choices: [
        { name: "auto — Detect existing or deploy lightweight registry (Recommended)", value: "auto" },
        { name: "deploy — Always deploy a new registry", value: "deploy" },
        { name: "existing — I have a registry already", value: "existing" },
      ],
      default: config.registry.mode,
    },
    {
      type: "input",
      name: "url",
      message: "Existing registry URL (e.g. my-registry.local:5000):",
      default: config.registry.url,
      when: (ans: Record<string, any>) => ans.mode === "existing",
    },
    {
      type: "input",
      name: "registryNamespace",
      message: "Registry image namespace:",
      default: config.registry.namespace || "forge",
    },
  ]);

  return {
    mode,
    url: url || "",
    namespace: registryNamespace || "forge",
  };
}

async function promptPostgres(
  config: ForgePlatformConfig,
): Promise<ForgePlatformConfig["postgres"]> {
  const { mode, host, port, database, username, password } =
    await inquirer.prompt<{
      mode: "deploy" | "existing";
      host: string;
      port: number;
      database: string;
      username: string;
      password: string;
    }>([
      {
        type: "list",
        name: "mode",
        message: "PostgreSQL database:",
        choices: [
          { name: "deploy — Install bundled PostgreSQL with extensions (Recommended)", value: "deploy" },
          { name: "existing — Connect to an existing PostgreSQL instance", value: "existing" },
        ],
        default: config.postgres.mode,
      },
      {
        type: "input",
        name: "host",
        message: "PostgreSQL host:",
        default: config.postgres.host,
        when: (ans: Record<string, any>) => ans.mode === "existing",
      },
      {
        type: "number",
        name: "port",
        message: "PostgreSQL port:",
        default: config.postgres.port || 5432,
        when: (ans: Record<string, any>) => ans.mode === "existing",
      },
      {
        type: "input",
        name: "database",
        message: "Database name:",
        default: config.postgres.database || "forge",
      },
      {
        type: "input",
        name: "username",
        message: "Database username:",
        default: config.postgres.username || "forge",
      },
      {
        type: "password",
        name: "password",
        message: "Database password (leave empty to auto-generate):",
        mask: "*",
      },
    ]);

  return {
    mode,
    host: host || "",
    port: port || 5432,
    database: database || "forge",
    username: username || "forge",
    password: password || "",
    existingSecret: "",
  };
}

async function promptComponents(
  config: ForgePlatformConfig,
): Promise<ForgePlatformConfig["components"]> {
  const { enabledComponents } = await inquirer.prompt<{
    enabledComponents: ComponentName[];
  }>([
    {
      type: "checkbox",
      name: "enabledComponents",
      message: "Select components to install:",
      choices: [
        { name: "PostgreSQL (with pgvector, pgmq, pg_cron, pgaudit, pgcrypto)", value: "postgres", checked: config.components.postgres },
        { name: "Model Proxy (AI model gateway)", value: "modelProxy", checked: config.components.modelProxy },
        { name: "Gateway API", value: "gatewayApi", checked: config.components.gatewayApi },
        { name: "Forge UI (Web dashboard)", value: "forgeUi", checked: config.components.forgeUi },
        { name: "Workspace Agent", value: "workspaceAgent", checked: config.components.workspaceAgent },
        { name: "Monitoring (Prometheus + Grafana)", value: "monitoring", checked: config.components.monitoring },
        { name: "Vault (Secret management)", value: "vault", checked: config.components.vault },
        { name: "Registry (Container registry)", value: "registry", checked: config.components.registry },
        { name: "OPA Policies", value: "opaPolicies", checked: config.components.opaPolicies },
      ],
    },
  ]);

  const components = allComponentsEnabled();
  const selected = new Set(enabledComponents);
  for (const key of Object.keys(components) as ComponentName[]) {
    components[key] = selected.has(key);
  }

  return components;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getCurrentContext(): string {
  try {
    return execSync("kubectl config current-context", {
      encoding: "utf-8",
      stdio: "pipe",
      timeout: 5_000,
    }).trim();
  } catch {
    return "";
  }
}
