import { describe, it, expect } from "vitest";
import {
  ROLE_PERMISSIONS,
  ROLE_LABELS,
  DEFAULT_ROLE,
  canDeployTo,
  rolesWithDeployAccess,
} from "./roles.js";

const KNOWN_ROLES = ["viewer", "developer", "platform-engineer", "security-admin"] as const;

describe("ROLE_PERMISSIONS", () => {
  it("contains exactly 4 roles", () => {
    expect(Object.keys(ROLE_PERMISSIONS).length).toBe(4);
  });

  it("contains all known roles", () => {
    for (const role of KNOWN_ROLES) {
      expect(ROLE_PERMISSIONS).toHaveProperty(role);
    }
  });

  it("each role has all required permission fields", () => {
    for (const [role, perms] of Object.entries(ROLE_PERMISSIONS)) {
      expect(Array.isArray(perms.canDeployTo)).toBe(true);
      expect(typeof perms.canManageSecrets).toBe("boolean");
      expect(typeof perms.canModifyPolicies).toBe("boolean");
      expect(typeof perms.canViewAuditLogs).toBe("boolean");
      expect(typeof perms.canApproveAccess).toBe("boolean");
      expect(typeof perms.maxClearance).toBe("string");
      expect(perms.maxClearance.length).toBeGreaterThan(0);
      expect(typeof perms.canManageModels).toBe("boolean");
      expect(typeof perms.canPromote).toBe("boolean");
    }
  });

  it("viewer has maxClearance 'internal' and cannot deploy", () => {
    const v = ROLE_PERMISSIONS["viewer"];
    expect(v.maxClearance).toBe("internal");
    expect(v.canDeployTo).toEqual([]);
    expect(v.canManageSecrets).toBe(false);
    expect(v.canModifyPolicies).toBe(false);
    expect(v.canViewAuditLogs).toBe(true);
  });

  it("developer can only deploy to dev", () => {
    const d = ROLE_PERMISSIONS["developer"];
    expect(d.canDeployTo).toEqual(["dev"]);
    expect(d.maxClearance).toBe("confidential");
  });

  it("platform-engineer can deploy to dev and staging", () => {
    const pe = ROLE_PERMISSIONS["platform-engineer"];
    expect(pe.canDeployTo).toEqual(["dev", "staging"]);
    expect(pe.maxClearance).toBe("CUI");
    expect(pe.canManageSecrets).toBe(true);
    expect(pe.canManageModels).toBe(true);
    expect(pe.canPromote).toBe(true);
  });

  it("security-admin has maxClearance 'classified' and can deploy everywhere", () => {
    const sa = ROLE_PERMISSIONS["security-admin"];
    expect(sa.maxClearance).toBe("classified");
    expect(sa.canDeployTo).toEqual(["dev", "staging", "production"]);
    expect(sa.canManageSecrets).toBe(true);
    expect(sa.canModifyPolicies).toBe(true);
    expect(sa.canViewAuditLogs).toBe(true);
    expect(sa.canApproveAccess).toBe(true);
    expect(sa.canManageModels).toBe(true);
    expect(sa.canPromote).toBe(true);
  });
});

describe("ROLE_LABELS", () => {
  it("has the same keys as ROLE_PERMISSIONS", () => {
    expect(Object.keys(ROLE_LABELS).sort()).toEqual(Object.keys(ROLE_PERMISSIONS).sort());
  });

  it("every label is a non-empty string", () => {
    for (const [key, label] of Object.entries(ROLE_LABELS)) {
      expect(typeof label).toBe("string");
      expect(label.length).toBeGreaterThan(0);
    }
  });

  it("has expected display labels", () => {
    expect(ROLE_LABELS["viewer"]).toBe("Viewer");
    expect(ROLE_LABELS["developer"]).toBe("Developer");
    expect(ROLE_LABELS["platform-engineer"]).toBe("Platform Engineer");
    expect(ROLE_LABELS["security-admin"]).toBe("Security Admin");
  });
});

describe("DEFAULT_ROLE", () => {
  it("is 'viewer'", () => {
    expect(DEFAULT_ROLE).toBe("viewer");
  });
});

describe("canDeployTo", () => {
  it("viewer cannot deploy to any environment", () => {
    expect(canDeployTo("viewer", "dev")).toBe(false);
    expect(canDeployTo("viewer", "staging")).toBe(false);
    expect(canDeployTo("viewer", "production")).toBe(false);
  });

  it("developer can deploy to dev but not staging or production", () => {
    expect(canDeployTo("developer", "dev")).toBe(true);
    expect(canDeployTo("developer", "staging")).toBe(false);
    expect(canDeployTo("developer", "production")).toBe(false);
  });

  it("platform-engineer can deploy to dev and staging but not production", () => {
    expect(canDeployTo("platform-engineer", "dev")).toBe(true);
    expect(canDeployTo("platform-engineer", "staging")).toBe(true);
    expect(canDeployTo("platform-engineer", "production")).toBe(false);
  });

  it("security-admin can deploy to all environments", () => {
    expect(canDeployTo("security-admin", "dev")).toBe(true);
    expect(canDeployTo("security-admin", "staging")).toBe(true);
    expect(canDeployTo("security-admin", "production")).toBe(true);
  });
});

describe("rolesWithDeployAccess", () => {
  it("dev returns viewer, developer, platform-engineer, security-admin", () => {
    const result = rolesWithDeployAccess("dev");
    expect(result).toEqual(["developer", "platform-engineer", "security-admin"]);
    // note: not viewer
    expect(result).not.toContain("viewer");
  });

  it("staging returns platform-engineer and security-admin", () => {
    const result = rolesWithDeployAccess("staging");
    expect(result).toEqual(["platform-engineer", "security-admin"]);
  });

  it("production returns only security-admin", () => {
    const result = rolesWithDeployAccess("production");
    expect(result).toEqual(["security-admin"]);
  });
});
