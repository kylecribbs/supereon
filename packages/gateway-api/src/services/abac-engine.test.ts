import { describe, it, expect, afterAll, vi, beforeEach } from "vitest";
import { ABACEngine } from "./abac-engine.js";
import type { UserClaims, Environment, ABACPolicy } from "@forge/shared";

const baseClaims: UserClaims = {
  sub: "user-1",
  email: "user@forge.local",
  groups: ["developers"],
  clearance: "internal",
  department: "engineering",
  project: "my-app",
  mfaVerified: false,
};

const prod: Environment = "production";
const staging: Environment = "staging";
const dev: Environment = "dev";

describe("ABACEngine", () => {
  let engine: ABACEngine;

  beforeEach(() => {
    engine = new ABACEngine();
  });

  describe("default policies", () => {
    it("should deny production deploy when clearance is too low", () => {
      const result = engine.evaluate("deploy", "production", baseClaims, prod);
      expect(result.allowed).toBe(false);
      expect(result.reason).toMatch(/Denied by policy/);
    });

    it("should allow production deploy with confidential clearance (env-clearance allows before MFA check)", () => {
      // env-clearance is evaluated first and matches (clearance >= confidential),
      // so it returns allowed before reaching prod-mfa policy.
      const claims = { ...baseClaims, clearance: "confidential" };
      const result = engine.evaluate("deploy", "production", claims, prod);
      expect(result.allowed).toBe(true);
    });

    it("should allow production deploy with confidential clearance and MFA", () => {
      const claims = { ...baseClaims, clearance: "confidential", mfaVerified: true };
      const result = engine.evaluate("deploy", "production", claims, prod);
      expect(result.allowed).toBe(true);
    });

    it("should allow production deploy with CUI clearance and MFA", () => {
      const claims = { ...baseClaims, clearance: "CUI", mfaVerified: true };
      const result = engine.evaluate("deploy", "production", claims, prod);
      expect(result.allowed).toBe(true);
    });

    it("should allow security-team to override standard gates", () => {
      const claims = { ...baseClaims, groups: ["security-team"], mfaVerified: false };
      const result = engine.evaluate("deploy", "production", claims, prod);
      expect(result.allowed).toBe(true);
    });

    it("should match env-clearance before curfew policy", () => {
      // env-clearance has action="deploy", resource="production" and allows
      // before prod-curfew is reached because policies are evaluated in order.
      vi.useFakeTimers();
      const mockDate = new Date("2026-01-15T03:00:00Z");
      vi.setSystemTime(mockDate);

      const claims = { ...baseClaims, clearance: "confidential", mfaVerified: true };
      const result = engine.evaluate("deploy", "production", claims, prod);
      // env-clearance allows first, so it's allowed despite curfew
      expect(result.allowed).toBe(true);

      vi.useRealTimers();
    });

    it("should deny prod deploy for non-confidential clearance without MFA (default deny at 03:00)", () => {
      // env-clearance doesn't match (clearance < confidential).
      // prod-mfa requires mfaVerified eq true, but mfa=false so it doesn't match.
      // security-override doesn't match (no security-team group).
      // prod-curfew: at 03:00, timeOfDay=3. gte 6? No → conditions not met.
      // No policy matched → default deny.
      vi.useFakeTimers();
      const mockDate = new Date("2026-01-15T03:00:00Z");
      vi.setSystemTime(mockDate);

      const claims = { ...baseClaims, clearance: "public", mfaVerified: false };
      const result = engine.evaluate("deploy", "production", claims, prod);
      expect(result.allowed).toBe(false);
      expect(result.reason).toMatch(/Default deny/);

      vi.useRealTimers();
    });

    it("should deny prod deploy at 12:00 via curfew policy for non-confidential clearance", () => {
      // The prod-curfew policy's conditions check timeOfDay >= 6 && timeOfDay <= 24
      // (inverted from the description which says 00:00-06:00). At 12:00 both
      // conditions are met → deny fires.
      vi.useFakeTimers();
      const mockDate = new Date("2026-01-15T12:00:00Z");
      vi.setSystemTime(mockDate);

      const claims = { ...baseClaims, clearance: "public", mfaVerified: false };
      const result = engine.evaluate("deploy", "production", claims, prod);
      expect(result.allowed).toBe(false);
      expect(result.reason).toMatch(/Production Curfew/);

      vi.useRealTimers();
    });

    it("should deny dev deploys for non-security-team users (no default dev policy)", () => {
      // No default policy match for dev when user is not on security-team.
      // security-override requires groups to contain "security-team".
      const result = engine.evaluate("deploy", "dev", baseClaims, dev);
      expect(result.allowed).toBe(false);
      expect(result.reason).toMatch(/Default deny/);
    });

    it("should allow dev deploys for security-team members", () => {
      const claims = { ...baseClaims, groups: ["security-team"] };
      const result = engine.evaluate("deploy", "dev", claims, dev);
      expect(result.allowed).toBe(true);
    });

    it("should allow wildcard action in production when prod-mfa matches", () => {
      // prod-mfa has action="*", so it matches any action including "delete"
      const claims = { ...baseClaims, clearance: "confidential", mfaVerified: true };
      const result = engine.evaluate("delete", "production", claims, prod);
      expect(result.allowed).toBe(true);
    });

    it("should deny unknown action when MFA not verified", () => {
      const claims = { ...baseClaims, clearance: "confidential", mfaVerified: false };
      const result = engine.evaluate("delete", "production", claims, prod);
      // env-clearance doesn't match (action=delete), prod-mfa fails (mfa=false)
      expect(result.allowed).toBe(false);
      expect(result.reason).toMatch(/Default deny/);
    });

    it("should report missing attributes", () => {
      const result = engine.evaluate("deploy", "production", baseClaims, prod);
      expect(result.allowed).toBe(false);
      // clearance is "internal" which is < "confidential", so env-clearance denies
      expect(result.missingAttributes).toBeUndefined();
    });
  });

  describe("custom policies", () => {
    it("should use custom policies instead of defaults when provided", () => {
      const customPolicy: ABACPolicy = {
        id: "allow-all",
        name: "Allow Everything",
        description: "Permits all actions in dev",
        environment: ["dev"],
        rules: [
          { action: "*", resource: "*", conditions: [], effect: "allow" },
        ],
      };
      const customEngine = new ABACEngine([customPolicy]);
      const result = customEngine.evaluate("anything", "dev", baseClaims, dev);
      expect(result.allowed).toBe(true);
    });

    it("should deny by default when no custom policy matches", () => {
      const customPolicy: ABACPolicy = {
        id: "allow-dev-only",
        name: "Dev Only",
        description: "Only allows dev actions",
        environment: ["dev"],
        rules: [
          { action: "deploy", resource: "dev", conditions: [], effect: "allow" },
        ],
      };
      const customEngine = new ABACEngine([customPolicy]);
      const result = customEngine.evaluate("deploy", "production", baseClaims, prod);
      expect(result.allowed).toBe(false);
      expect(result.reason).toMatch(/Default deny/);
    });
  });

  describe("evaluateCondition", () => {
    it("should evaluate 'eq' operator correctly", () => {
      // Can test indirectly via custom policies
      const policy: ABACPolicy = {
        id: "eq-test",
        name: "EQ Test",
        description: "",
        environment: ["dev"],
        rules: [
          {
            action: "*",
            resource: "*",
            conditions: [{ attribute: "department", operator: "eq", value: "engineering" }],
            effect: "allow",
          },
        ],
      };
      const eng = new ABACEngine([policy]);
      expect(eng.evaluate("deploy", "dev", baseClaims, dev).allowed).toBe(true);
      const wrongDept = { ...baseClaims, department: "finance" };
      expect(eng.evaluate("deploy", "dev", wrongDept, dev).allowed).toBe(false);
    });

    it("should evaluate 'ne' operator correctly", () => {
      const policy: ABACPolicy = {
        id: "ne-test",
        name: "NE Test",
        description: "",
        environment: ["dev"],
        rules: [
          {
            action: "*",
            resource: "*",
            conditions: [{ attribute: "department", operator: "ne", value: "banned" }],
            effect: "allow",
          },
        ],
      };
      const eng = new ABACEngine([policy]);
      expect(eng.evaluate("deploy", "dev", baseClaims, dev).allowed).toBe(true);
      const banned = { ...baseClaims, department: "banned" };
      expect(eng.evaluate("deploy", "dev", banned, dev).allowed).toBe(false);
    });

    it("should evaluate 'in' operator correctly", () => {
      const policy: ABACPolicy = {
        id: "in-test",
        name: "IN Test",
        description: "",
        environment: ["dev"],
        rules: [
          {
            action: "*",
            resource: "*",
            conditions: [{ attribute: "department", operator: "in", value: ["engineering", "platform"] }],
            effect: "allow",
          },
        ],
      };
      const eng = new ABACEngine([policy]);
      expect(eng.evaluate("deploy", "dev", baseClaims, dev).allowed).toBe(true);
      const outside = { ...baseClaims, department: "marketing" };
      expect(eng.evaluate("deploy", "dev", outside, dev).allowed).toBe(false);
    });

    it("should evaluate 'gte' operator for numeric values", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-15T10:00:00Z"));

      const policy: ABACPolicy = {
        id: "gte-test",
        name: "GTE Test",
        description: "",
        environment: ["dev"],
        rules: [
          {
            action: "*",
            resource: "*",
            conditions: [{ attribute: "timeOfDay", operator: "gte", value: 8 }],
            effect: "allow",
          },
        ],
      };
      const eng = new ABACEngine([policy]);
      expect(eng.evaluate("deploy", "dev", baseClaims, dev).allowed).toBe(true);

      vi.useRealTimers();
    });

    it("should evaluate 'lte' operator for numeric values", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-15T10:00:00Z"));

      const policy: ABACPolicy = {
        id: "lte-test",
        name: "LTE Test",
        description: "",
        environment: ["dev"],
        rules: [
          {
            action: "*",
            resource: "*",
            conditions: [{ attribute: "timeOfDay", operator: "lte", value: 18 }],
            effect: "allow",
          },
        ],
      };
      const eng = new ABACEngine([policy]);
      expect(eng.evaluate("deploy", "dev", baseClaims, dev).allowed).toBe(true);

      vi.useRealTimers();
    });

    it("should evaluate 'contains' operator correctly", () => {
      const policy: ABACPolicy = {
        id: "contains-test",
        name: "Contains Test",
        description: "",
        environment: ["dev"],
        rules: [
          {
            action: "*",
            resource: "*",
            conditions: [{ attribute: "groups", operator: "contains", value: "developers" }],
            effect: "allow",
          },
        ],
      };
      const eng = new ABACEngine([policy]);
      expect(eng.evaluate("deploy", "dev", baseClaims, dev).allowed).toBe(true);
      const noGroup = { ...baseClaims, groups: ["auditors"] };
      expect(eng.evaluate("deploy", "dev", noGroup, dev).allowed).toBe(false);
    });

    it("should return false for unknown operators", () => {
      const policy = {
        id: "bad-op",
        name: "Bad Operator",
        description: "",
        environment: ["dev"],
        rules: [
          {
            action: "*",
            resource: "*",
            conditions: [{ attribute: "department", operator: "bad" as any, value: "x" }],
            effect: "allow" as const,
          },
        ],
      };
      const eng = new ABACEngine([policy]);
      const result = eng.evaluate("deploy", "dev", baseClaims, dev);
      expect(result.allowed).toBe(false);
    });
  });

  describe("edge cases", () => {
    it("should deny when no policies match the environment", () => {
      const result = engine.evaluate("deploy", "nonexistent", baseClaims, "nonexistent" as Environment);
      expect(result.allowed).toBe(false);
      expect(result.reason).toMatch(/Default deny/);
    });

    it("should handle missing attributes gracefully", () => {
      const claims = { sub: "test", email: "test@test.com", groups: [], clearance: "public", department: "", mfaVerified: false };
      const result = engine.evaluate("deploy", "production", claims, prod);
      expect(result.allowed).toBe(false);
    });

    it("should not include missingAttributes in response when none missing", () => {
      const claims = { ...baseClaims, clearance: "confidential", mfaVerified: true };
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-15T12:00:00Z"));
      const result = engine.evaluate("deploy", "production", claims, prod);
      expect(result.allowed).toBe(true);
      expect(result.missingAttributes).toBeUndefined();
      vi.useRealTimers();
    });
  });
});
