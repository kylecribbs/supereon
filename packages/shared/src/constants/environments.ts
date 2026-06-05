import type { Environment, ImpactLevel } from "../types/config.js";
import type { PolicyMode } from "../types/policy.js";

/**
 * Per-environment resource quota defaults.
 * Each value is expressed as a Kubernetes resource string.
 */
export interface EnvironmentQuota {
  cpu: string;
  memory: string;
  maxReplicas: number;
}

/**
 * PostgreSQL configuration per environment.
 */
export interface PostgresConfig {
  nodes: number;
  cores: number;
  ramGb: number;
  replicationFactor: number;
}

/**
 * Scan behavior configuration per environment.
 */
export interface ScanConfig {
  /** Fail the build if a critical vulnerability is found. */
  blockOnCritical: boolean;
  /** Fail the build if any vulnerability is found. */
  blockOnAny: boolean;
}

/**
 * Complete per-environment configuration profile.
 */
export interface EnvironmentConfig {
  quota: EnvironmentQuota;
  postgres: PostgresConfig;
  policyMode: PolicyMode;
  scan: ScanConfig;
  requireImageSignature: boolean;
  networkPolicyMode: "restrictive" | "standard" | "permissive";
  auditLevel: "debug" | "info" | "warn" | "error";
  sessionTimeoutMs: number;
}

/**
 * Environment-specific configuration defaults for dev, staging, and production.
 */
export const ENVIRONMENT_CONFIGS: Record<Environment, EnvironmentConfig> = {
  dev: {
    quota: { cpu: "1", memory: "2Gi", maxReplicas: 2 },
    postgres: { nodes: 1, cores: 1, ramGb: 2, replicationFactor: 1 },
    policyMode: "warning" as PolicyMode,
    scan: { blockOnCritical: false, blockOnAny: false },
    requireImageSignature: false,
    networkPolicyMode: "permissive",
    auditLevel: "debug",
    sessionTimeoutMs: 8 * 60 * 60 * 1000, // 8 hours
  },
  staging: {
    quota: { cpu: "2", memory: "4Gi", maxReplicas: 3 },
    postgres: { nodes: 2, cores: 2, ramGb: 8, replicationFactor: 2 },
    policyMode: "enforce" as PolicyMode,
    scan: { blockOnCritical: true, blockOnAny: false },
    requireImageSignature: true,
    networkPolicyMode: "standard",
    auditLevel: "info",
    sessionTimeoutMs: 4 * 60 * 60 * 1000, // 4 hours
  },
  production: {
    quota: { cpu: "4", memory: "8Gi", maxReplicas: 6 },
    postgres: { nodes: 3, cores: 4, ramGb: 16, replicationFactor: 3 },
    policyMode: "strict" as PolicyMode,
    scan: { blockOnCritical: true, blockOnAny: true },
    requireImageSignature: true,
    networkPolicyMode: "restrictive",
    auditLevel: "warn",
    sessionTimeoutMs: 2 * 60 * 60 * 1000, // 2 hours
  },
};

/**
 * Default impact level classification per environment.
 * Production requires at least "moderate"; dev defaults to "low".
 */
export const ENVIRONMENT_IMPACT_LEVELS: Record<Environment, ImpactLevel> = {
  dev: "low",
  staging: "moderate",
  production: "high",
};

/**
 * Display labels for each environment.
 */
export const ENVIRONMENT_LABELS: Record<Environment, string> = {
  dev: "Development",
  staging: "Staging",
  production: "Production",
};

/**
 * Ordered list of environments from least to most critical.
 */
export const ENVIRONMENT_ORDER: Environment[] = ["dev", "staging", "production"];

/**
 * Validates that a string is a recognized environment name.
 *
 * @param value - The string to validate.
 * @returns Whether the string is a valid `Environment`.
 */
export function isValidEnvironment(value: string): value is Environment {
  return (ENVIRONMENT_ORDER as readonly string[]).includes(value);
}
