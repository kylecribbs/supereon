/**
 * Environment names supported by SecureAI Forge.
 */
export type Environment = "dev" | "staging" | "production";

/**
 * Supported application runtime languages.
 */
export type Language = "nodejs" | "python" | "go";

/**
 * Supported web frameworks.
 */
export type Framework = "fastapi" | "express" | "fastify" | "gin" | "generic";

/**
 * Security impact level for the system.
 */
export type ImpactLevel = "low" | "moderate" | "high";

/**
 * The top-level configuration object for a Forge application (forge.yaml).
 */
export interface ForgeConfig {
  apiVersion: "forge.sh/v1";
  kind: "App";
  metadata: {
    name: string;
    version: string;
    description?: string;
    project?: string;
  };
  spec: {
    language: Language;
    framework: Framework;
    impact: ImpactLevel;
    environment: Environment;
    dependencies: Dependency[];
    data: DataDeclaration[];
    secrets: SecretDeclaration[];
    resources: ResourceRequirements;
    networking: NetworkingConfig;
    models: ModelUsage[];
  };
}

/**
 * An external dependency declared by the application.
 */
export interface Dependency {
  name: string;
  version?: string;
  approved?: boolean;
}

/**
 * Resource limits for the application container.
 */
export interface ResourceRequirements {
  cpu: string;
  memory: string;
  storage?: string;
}

/**
 * Network ingress and egress configuration.
 */
export interface NetworkingConfig {
  ingress: boolean;
  cors?: CORSConfig;
  egress?: EgressRule[];
}

/**
 * CORS (Cross-Origin Resource Sharing) configuration.
 */
export interface CORSConfig {
  allowedOrigins: string[];
  allowedMethods: string[];
}

/**
 * An outbound network access rule.
 */
export interface EgressRule {
  host: string;
  port: number;
  protocol: "TCP" | "UDP";
}

/**
 * An application manifest used for deployment tracking.
 */
export interface AppManifest {
  appName: string;
  version: string;
  environment: Environment;
  commitSha: string;
  image: string;
  deployedAt: string;
  deployedBy: string;
}

/**
 * Data declaration embedded in the ForgeConfig spec.
 * (Minimal form; see data.ts for the full DataDeclaration.)
 */
export interface DataDeclaration {
  table: string;
  classification: string;
  fields?: { name: string; type: string; classification?: string; encrypted?: boolean }[];
  retention?: string;
  autoExpire?: string;
  deletion?: string;
}

/**
 * Secret declaration embedded in the ForgeConfig spec.
 * (Minimal form; see secrets.ts for the full SecretDeclaration.)
 */
export interface SecretDeclaration {
  name: string;
  type: string;
  path?: string;
  rotation?: string;
}

/**
 * A model usage declaration within the app spec.
 */
export interface ModelUsage {
  name: string;
  provider: string;
  modelId?: string;
  endpoint?: string;
  enabled: boolean;
  rateLimit?: number;
  approvedFor?: Environment[];
  costPerTokenInput?: number;
  costPerTokenOutput?: number;
}
