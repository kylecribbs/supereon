import type { ClassificationTier } from "../types/data.js";

/**
 * Metadata for a data classification tier.
 */
export interface ClassificationTierInfo {
  label: string;
  description: string;
  /** Whether encryption-at-rest is required. */
  encryptAtRest: boolean;
  /** Whether encryption-in-transit is required. */
  encryptInTransit: boolean;
  /** Whether field-level encryption is required. */
  requireFieldLevelEncryption: boolean;
  /** Whether CUI markings are required. */
  requiresCUIMarking: boolean;
  /** Whether an audit trail is mandatory. */
  requireAuditTrail: boolean;
  /** The numeric level (higher = more sensitive). */
  level: number;
}

/**
 * Classification tier definitions with encryption and audit requirements.
 */
export const CLASSIFICATION_TIERS: Record<ClassificationTier, ClassificationTierInfo> = {
  public: {
    label: "Public",
    description: "Information that can be freely disclosed to the public.",
    encryptAtRest: false,
    encryptInTransit: true,
    requireFieldLevelEncryption: false,
    requiresCUIMarking: false,
    requireAuditTrail: false,
    level: 0,
  },
  internal: {
    label: "Internal",
    description: "Information intended for internal use only.",
    encryptAtRest: true,
    encryptInTransit: true,
    requireFieldLevelEncryption: false,
    requiresCUIMarking: false,
    requireAuditTrail: false,
    level: 1,
  },
  confidential: {
    label: "Confidential",
    description: "Sensitive business information with restricted access.",
    encryptAtRest: true,
    encryptInTransit: true,
    requireFieldLevelEncryption: true,
    requiresCUIMarking: false,
    requireAuditTrail: true,
    level: 2,
  },
  CUI: {
    label: "CUI",
    description: "Controlled Unclassified Information per NIST 800-171.",
    encryptAtRest: true,
    encryptInTransit: true,
    requireFieldLevelEncryption: true,
    requiresCUIMarking: true,
    requireAuditTrail: true,
    level: 3,
  },
  classified: {
    label: "Classified",
    description: "National security information requiring special handling.",
    encryptAtRest: true,
    encryptInTransit: true,
    requireFieldLevelEncryption: true,
    requiresCUIMarking: false,
    requireAuditTrail: true,
    level: 4,
  },
};

/**
 * Returns `true` if the `tier` requires encryption-at-rest.
 *
 * @param tier - The classification tier.
 * @returns Whether encryption-at-rest is required.
 */
export function requiresEncryptionAtRest(tier: ClassificationTier): boolean {
  return CLASSIFICATION_TIERS[tier].encryptAtRest;
}

/**
 * Returns `true` if the `tier` requires a full audit trail.
 *
 * @param tier - The classification tier.
 * @returns Whether an audit trail is mandatory.
 */
export function requiresAuditTrail(tier: ClassificationTier): boolean {
  return CLASSIFICATION_TIERS[tier].requireAuditTrail;
}
