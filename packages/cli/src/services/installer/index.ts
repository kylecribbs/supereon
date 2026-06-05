/**
 * Installer services barrel export.
 *
 * @module services/installer
 */

// Types
export type {
  ForgePlatformConfig,
  ClusterConfig,
  IngressConfig,
  TlsConfig,
  RegistryConfig,
  PostgresConfig,
  ComponentsConfig,
  ModelProxyBackend,
  ModelProxyConfig,
  InstallStatus,
  BundleManifest,
  BundleChart,
  BundleImage,
  BundleMigration,
  BundleBinary,
  BundleChecksums,
  ComponentName,
  StepResult,
  InstallResult,
  InstallOptions,
  UpgradeOptions,
  PackageOptions,
} from "./types.js";

export { blankPlatformConfig, allComponentsEnabled } from "./types.js";

// Bundle loading
export { loadBundle, verifyChecksums, getImagePaths, getMigrationPaths, getChartPath, getBundleVersion } from "./bundle.js";
export type { LoadedBundle } from "./bundle.js";

// Image loading
export { loadAndPushImages, loadImagesLocal } from "./image-loader.js";
export type { ImageLoaderOptions } from "./image-loader.js";

// Registry
export { ensureRegistry } from "./registry.js";
export type { RegistryOptions } from "./registry.js";

// Ingress
export { ensureIngress } from "./ingress.js";
export type { IngressOptions } from "./ingress.js";

// Cert-manager
export { ensureCertManager } from "./cert-manager.js";
export type { CertManagerOptions } from "./cert-manager.js";

// Helm installer
export { installCharts, upgradeCharts } from "./helm-installer.js";
export type { HelmInstallOptions } from "./helm-installer.js";

// DB convergence
export { convergeDatabase, waitForDatabase, getPostgresPassword } from "./db-converge.js";
export type { DbConvergeOptions } from "./db-converge.js";

// Wizard
export { runWizard } from "./wizard.js";

// Diagnostics
export { generateDiagnosticReport, printStepSummary } from "./diagnostics.js";
