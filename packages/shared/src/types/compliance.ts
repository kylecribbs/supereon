import type { Environment, ImpactLevel } from "./config.js";

/**
 * A single NIST 800-53 control with implementation details.
 */
export interface NISTControl {
  id: string;
  family: string;
  title: string;
  description: string;
  implementation: string;
  status: "implemented" | "partial" | "planned" | "not-applicable";
  evidence: string[];
  lastAssessed?: string;
}

/**
 * A System Security Plan (SSP) document for an application.
 */
export interface SSPDocument {
  systemName: string;
  impactLevel: ImpactLevel;
  controls: NISTControl[];
  generatedAt: string;
  version: string;
}

/**
 * A Plan of Action and Milestones (POA&M) entry tracking a resolved or open finding.
 */
export interface POAMEntry {
  id: string;
  control: string;
  weakness: string;
  severity: "low" | "moderate" | "high";
  remediationPlan: string;
  scheduledCompletion: string;
  status: "open" | "in-progress" | "closed";
}

/**
 * Overall compliance status for an application environment.
 */
export interface ComplianceStatus {
  appName: string;
  environment: Environment;
  impact: ImpactLevel;
  totalControls: number;
  implemented: number;
  partial: number;
  planned: number;
  notApplicable: number;
  lastAssessment?: string;
  driftDetected: boolean;
}
