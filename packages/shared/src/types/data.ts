/**
 * Data classification tiers aligned with FedRAMP / NIST 800-53.
 */
export type ClassificationTier = "public" | "internal" | "confidential" | "CUI" | "classified";

/**
 * Supported deletion policy types for data retention.
 */
export type DeletionPolicy = "automatic" | "right-to-be-forgotten" | "manual";

/**
 * A complete declaration of a data table and its classification.
 */
export interface DataDeclaration {
  table: string;
  classification: ClassificationTier;
  fields?: DataField[];
  retention?: string;
  autoExpire?: string;
  deletion?: DeletionPolicy;
}

/**
 * A single field-level classification within a data table.
 */
export interface DataField {
  name: string;
  type: string;
  classification: ClassificationTier;
  encrypted?: boolean;
}

/**
 * A scheduled data retention policy for a table.
 */
export interface RetentionPolicy {
  table: string;
  retentionDays: number;
  deletionPolicy: DeletionPolicy;
  pgCronSchedule: string;
}
