/**
 * Core types for the Forge air-gapped installer.
 *
 * @module services/installer/types
 */

// ---------------------------------------------------------------------------
// forge-config.yaml schema
// ---------------------------------------------------------------------------

/**
 * The platform installation configuration persisted to `forge-config.yaml`.
 * Created by the interactive wizard on first `forge install` and reused
 * for subsequent installs and upgrades.
 */
export interface ForgePlatformConfig {
  apiVersion: "forge.sh/v1alpha1";
  kind: "PlatformConfig";

  /** Cluster identification and targeting. */
  cluster: ClusterConfig;

  /** Network ingress configuration. */
  ingress: IngressConfig;

  /** Container registry for air-gapped image distribution. */
  registry: RegistryConfig;

  /** PostgreSQL database configuration. */
  postgres: PostgresConfig;

  /** Cert-manager / TLS configuration. */
  tls: TlsConfig;

  /** Component toggle flags — each can be disabled with `--skip <name>`. */
  components: ComponentsConfig;

  /** AI model proxy backends (configured post-install). */
  modelProxy: ModelProxyConfig;

  /** Installation state — managed by forge, do not edit manually. */
  status: InstallStatus;
}

export interface ClusterConfig {
  /** kubectl context to target (auto-detected if empty). */
  context: string;
  /** Primary namespace for the platform. */
  namespace: string;
}

export interface IngressConfig {
  /** Ingress controller strategy. */
  type: "nginx" | "byo" | "none";
  /** Hostname for the platform. */
  host: string;
}

export interface TlsConfig {
  /** TLS certificate provisioning mode. */
  mode: "self-signed" | "byo" | "none";
  /** Path to a TLS certificate file (BYO mode). */
  cert: string;
  /** Path to a TLS key file (BYO mode). */
  key: string;
}

export interface RegistryConfig {
  /**
   * - `auto`  — detect existing registry; deploy lightweight one if absent.
   * - `deploy` — always deploy the bundled registry chart.
   * - `existing` — use the registry at `url`.
   */
  mode: "auto" | "deploy" | "existing";
  /** URL of an existing registry (used when mode=existing). */
  url: string;
  /** Registry namespace for Forge images. */
  namespace: string;
}

export interface PostgresConfig {
  /**
   * - `deploy` — install the bundled PostgreSQL chart.
   * - `existing` — connect to an existing PostgreSQL instance.
   */
  mode: "deploy" | "existing";
  /** Database host (required when mode=existing). */
  host: string;
  /** Database port. */
  port: number;
  /** Database name. */
  database: string;
  /** Database username. */
  username: string;
  /** Database password (auto-generated if empty). */
  password: string;
  /** Name of an existing Kubernetes Secret containing DB credentials. */
  existingSecret: string;
}

export interface ComponentsConfig {
  postgres: boolean;
  modelProxy: boolean;
  gatewayApi: boolean;
  forgeUi: boolean;
  workspaceAgent: boolean;
  monitoring: boolean;
  vault: boolean;
  registry: boolean;
  opaPolicies: boolean;
}

export interface ModelProxyBackend {
  type: "ollama" | "bedrock" | "openai" | "openai-compatible";
  endpoint: string;
  apiKey: string;
  model: string;
}

export interface ModelProxyConfig {
  backends: ModelProxyBackend[];
}

export interface InstallStatus {
  /** Version of the last successfully installed bundle. */
  version: string;
  /** ISO-8601 timestamp of the initial installation. */
  installedAt: string;
  /** ISO-8601 timestamp of the last upgrade. */
  upgradedAt: string;
}

// ---------------------------------------------------------------------------
// Offline bundle manifest (manifest.json)
// ---------------------------------------------------------------------------

/**
 * `manifest.json` — describes every artefact inside the offline bundle.
 */
export interface BundleManifest {
  /** Bundle / platform version (semver). */
  version: string;
  /** ISO-8601 creation timestamp. */
  createdAt: string;
  /** Target CPU architecture. */
  arch: "amd64" | "arm64";
  /** Helm charts included in the bundle. */
  charts: BundleChart[];
  /** Container images saved as `.tar` files. */
  images: BundleImage[];
  /** Database migration / convergence SQL files. */
  migrations: BundleMigration[];
  /** CLI binary bundled for convenience. */
  bin: BundleBinary | null;
  /** Top-level checksums. */
  checksums: BundleChecksums;
}

export interface BundleChart {
  name: string;
  version: string;
  /** Relative path inside the bundle (e.g. "charts/postgres"). */
  path: string;
}

export interface BundleImage {
  /** Full image reference including tag (e.g. "forge/forge-ui:0.1.0"). */
  name: string;
  /** Relative path to the `docker save` tarball. */
  file: string;
  /** SHA-256 of the tarball. */
  sha256: string;
}

export interface BundleMigration {
  /** Migration file name. */
  name: string;
  /** SHA-256 of the file contents. */
  sha256: string;
}

export interface BundleBinary {
  /** Relative path to the forge binary. */
  path: string;
  /** SHA-256 of the binary. */
  sha256: string;
}

export interface BundleChecksums {
  /** SHA-256 of the entire `.tar.gz` archive. */
  tarball: string;
}

// ---------------------------------------------------------------------------
// Installer operation types
// ---------------------------------------------------------------------------

/** All supported component names that can be passed to `--skip`. */
export type ComponentName = keyof ComponentsConfig;

/**
 * Result of a single installation step (used for verbose diagnostics).
 */
export interface StepResult {
  /** Step name (e.g. "registry", "postgres", "forge-ui"). */
  step: string;
  /** Whether the step succeeded. */
  ok: boolean;
  /** Duration in milliseconds. */
  durationMs: number;
  /** Human-readable message on success. */
  message?: string;
  /** Error details on failure. */
  error?: string;
  /** stdout / stderr captured from external tools. */
  output?: string;
}

/**
 * Aggregate result returned by `forge install` and `forge upgrade`.
 */
export interface InstallResult {
  /** Overall success. */
  ok: boolean;
  /** Version that was installed / upgraded to. */
  version: string;
  /** Per-step results in execution order. */
  steps: StepResult[];
  /** Elapsed wall-clock time in ms. */
  totalDurationMs: number;
  /** Human-readable summary for terminal output. */
  summary: string;
}

/**
 * Options accepted by the `forge install` command.
 */
export interface InstallOptions {
  /** Path to the offline bundle directory or `.tar.gz`. */
  bundle: string;
  /** Path to an existing `forge-config.yaml` (skip wizard). */
  config?: string;
  /** Components to skip. */
  skip: ComponentName[];
  /** Kubernetes namespace override. */
  namespace?: string;
  /** kubectl context override. */
  context?: string;
  /** Run the interactive wizard even if config exists. */
  reconfigure: boolean;
  /** Verbose output with full diagnostics. */
  verbose: boolean;
  /** Timeout in seconds for each Helm operation. */
  timeout: number;
}

/**
 * Options accepted by the `forge upgrade` command.
 */
export interface UpgradeOptions {
  /** Path to the new offline bundle directory or `.tar.gz`. */
  bundle: string;
  /** Path to an existing `forge-config.yaml`. */
  config?: string;
  /** Components to skip during upgrade. */
  skip: ComponentName[];
  /** Verbose output with full diagnostics. */
  verbose: boolean;
  /** Timeout in seconds for each Helm operation. */
  timeout: number;
}

/**
 * Options accepted by the `forge package` command.
 */
export interface PackageOptions {
  /** Version tag for the bundle (defaults to package.json version). */
  version?: string;
  /** Target architecture. */
  arch: "amd64" | "arm64";
  /** Output directory for the `.tar.gz`. */
  output?: string;
  /** Path to a custom charts directory. */
  chartsDir?: string;
  /** Path to a custom migrations directory. */
  migrationsDir?: string;
  /** Include the forge CLI binary in the bundle. */
  includeBin: boolean;
}

// ---------------------------------------------------------------------------
// Helper: default values
// ---------------------------------------------------------------------------

/** Returns a `ComponentsConfig` with every component enabled. */
export function allComponentsEnabled(): ComponentsConfig {
  return {
    postgres: true,
    modelProxy: true,
    gatewayApi: true,
    forgeUi: true,
    workspaceAgent: true,
    monitoring: true,
    vault: true,
    registry: true,
    opaPolicies: true,
  };
}

/** Returns a blank `ForgePlatformConfig` suitable for the wizard. */
export function blankPlatformConfig(): ForgePlatformConfig {
  return {
    apiVersion: "forge.sh/v1alpha1",
    kind: "PlatformConfig",
    cluster: {
      context: "",
      namespace: "forge-platform",
    },
    ingress: {
      type: "nginx",
      host: "forge.local",
    },
    tls: {
      mode: "self-signed",
      cert: "",
      key: "",
    },
    registry: {
      mode: "auto",
      url: "",
      namespace: "forge",
    },
    postgres: {
      mode: "deploy",
      host: "",
      port: 5432,
      database: "forge",
      username: "forge",
      password: "",
      existingSecret: "",
    },
    components: allComponentsEnabled(),
    modelProxy: {
      backends: [],
    },
    status: {
      version: "",
      installedAt: "",
      upgradedAt: "",
    },
  };
}
