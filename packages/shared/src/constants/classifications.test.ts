import { describe, it, expect } from "vitest";
import {
  CLASSIFICATION_TIERS,
  requiresEncryptionAtRest,
  requiresAuditTrail,
} from "./classifications.js";

const KNOWN_TIERS = ["public", "internal", "confidential", "CUI", "classified"] as const;

describe("CLASSIFICATION_TIERS", () => {
  it("contains exactly 5 tiers", () => {
    expect(Object.keys(CLASSIFICATION_TIERS).length).toBe(5);
  });

  it("contains all known tiers", () => {
    for (const tier of KNOWN_TIERS) {
      expect(CLASSIFICATION_TIERS).toHaveProperty(tier);
    }
  });

  it("every tier has all required fields", () => {
    for (const [tier, info] of Object.entries(CLASSIFICATION_TIERS)) {
      expect(typeof info.label).toBe("string");
      expect(info.label.length).toBeGreaterThan(0);
      expect(typeof info.description).toBe("string");
      expect(info.description.length).toBeGreaterThan(0);
      expect(typeof info.encryptAtRest).toBe("boolean");
      expect(typeof info.encryptInTransit).toBe("boolean");
      expect(typeof info.requireFieldLevelEncryption).toBe("boolean");
      expect(typeof info.requiresCUIMarking).toBe("boolean");
      expect(typeof info.requireAuditTrail).toBe("boolean");
      expect(typeof info.level).toBe("number");
      expect(Number.isInteger(info.level)).toBe(true);
    }
  });

  it("tiers have increasing levels from 0 to 4", () => {
    expect(CLASSIFICATION_TIERS["public"].level).toBe(0);
    expect(CLASSIFICATION_TIERS["internal"].level).toBe(1);
    expect(CLASSIFICATION_TIERS["confidential"].level).toBe(2);
    expect(CLASSIFICATION_TIERS["CUI"].level).toBe(3);
    expect(CLASSIFICATION_TIERS["classified"].level).toBe(4);
  });

  it("all tiers except public have encryptAtRest true", () => {
    expect(CLASSIFICATION_TIERS["public"].encryptAtRest).toBe(false);
    expect(CLASSIFICATION_TIERS["internal"].encryptAtRest).toBe(true);
    expect(CLASSIFICATION_TIERS["confidential"].encryptAtRest).toBe(true);
    expect(CLASSIFICATION_TIERS["CUI"].encryptAtRest).toBe(true);
    expect(CLASSIFICATION_TIERS["classified"].encryptAtRest).toBe(true);
  });

  it("all tiers have encryptInTransit true", () => {
    for (const tier of KNOWN_TIERS) {
      expect(CLASSIFICATION_TIERS[tier].encryptInTransit).toBe(true);
    }
  });

  it("field-level encryption is required only for confidential and above", () => {
    expect(CLASSIFICATION_TIERS["public"].requireFieldLevelEncryption).toBe(false);
    expect(CLASSIFICATION_TIERS["internal"].requireFieldLevelEncryption).toBe(false);
    expect(CLASSIFICATION_TIERS["confidential"].requireFieldLevelEncryption).toBe(true);
    expect(CLASSIFICATION_TIERS["CUI"].requireFieldLevelEncryption).toBe(true);
    expect(CLASSIFICATION_TIERS["classified"].requireFieldLevelEncryption).toBe(true);
  });

  it("CUI is the only tier with requiresCUIMarking true", () => {
    expect(CLASSIFICATION_TIERS["public"].requiresCUIMarking).toBe(false);
    expect(CLASSIFICATION_TIERS["internal"].requiresCUIMarking).toBe(false);
    expect(CLASSIFICATION_TIERS["confidential"].requiresCUIMarking).toBe(false);
    expect(CLASSIFICATION_TIERS["CUI"].requiresCUIMarking).toBe(true);
    expect(CLASSIFICATION_TIERS["classified"].requiresCUIMarking).toBe(false);
  });

  it("audit trail is required for confidential, CUI, and classified", () => {
    expect(CLASSIFICATION_TIERS["public"].requireAuditTrail).toBe(false);
    expect(CLASSIFICATION_TIERS["internal"].requireAuditTrail).toBe(false);
    expect(CLASSIFICATION_TIERS["confidential"].requireAuditTrail).toBe(true);
    expect(CLASSIFICATION_TIERS["CUI"].requireAuditTrail).toBe(true);
    expect(CLASSIFICATION_TIERS["classified"].requireAuditTrail).toBe(true);
  });

  it("public has label 'Public' with correct description", () => {
    const t = CLASSIFICATION_TIERS["public"];
    expect(t.label).toBe("Public");
    expect(t.description).toContain("freely disclosed");
  });

  it("CUI has label 'CUI' with description referencing NIST 800-171", () => {
    const t = CLASSIFICATION_TIERS["CUI"];
    expect(t.label).toBe("CUI");
    expect(t.description).toContain("800-171");
  });

  it("classified has label 'Classified' with highest level", () => {
    const t = CLASSIFICATION_TIERS["classified"];
    expect(t.label).toBe("Classified");
    expect(t.level).toBe(4);
  });
});

describe("requiresEncryptionAtRest", () => {
  it("returns false for public", () => {
    expect(requiresEncryptionAtRest("public")).toBe(false);
  });

  it("returns true for internal", () => {
    expect(requiresEncryptionAtRest("internal")).toBe(true);
  });

  it("returns true for confidential", () => {
    expect(requiresEncryptionAtRest("confidential")).toBe(true);
  });

  it("returns true for CUI", () => {
    expect(requiresEncryptionAtRest("CUI")).toBe(true);
  });

  it("returns true for classified", () => {
    expect(requiresEncryptionAtRest("classified")).toBe(true);
  });
});

describe("requiresAuditTrail", () => {
  it("returns false for public", () => {
    expect(requiresAuditTrail("public")).toBe(false);
  });

  it("returns false for internal", () => {
    expect(requiresAuditTrail("internal")).toBe(false);
  });

  it("returns true for confidential", () => {
    expect(requiresAuditTrail("confidential")).toBe(true);
  });

  it("returns true for CUI", () => {
    expect(requiresAuditTrail("CUI")).toBe(true);
  });

  it("returns true for classified", () => {
    expect(requiresAuditTrail("classified")).toBe(true);
  });
});
