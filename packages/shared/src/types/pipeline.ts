import type { Environment } from "./config.js";

/**
 * Named stages in the Forge pipeline.
 */
export type PipelineStageName = "commit" | "build" | "scan" | "package" | "deploy" | "monitor";

/**
 * A single stage within a pipeline run with its execution status.
 */
export interface PipelineStage {
  name: PipelineStageName;
  status: "pending" | "running" | "success" | "failed" | "skipped";
  startedAt?: string;
  completedAt?: string;
  output?: Record<string, unknown>;
}

/**
 * A complete pipeline run for an application deployment.
 */
export interface PipelineRun {
  id: string;
  appName: string;
  environment: Environment;
  commit: string;
  stages: PipelineStage[];
  status: "pending" | "running" | "success" | "failed";
  triggeredBy: string;
  triggeredAt: string;
  completedAt?: string;
  artifacts: PipelineArtifact[];
}

/**
 * An artifact produced during a pipeline run.
 */
export interface PipelineArtifact {
  type: "sbom" | "scan-report" | "license-report" | "signed-image" | "manifest" | "pipeline-log";
  path: string;
  hash?: string;
}
