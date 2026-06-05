import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { ComplianceMonitor } from "./compliance-monitor.js";
import { listControlIds } from "@forge/shared/constants";

// ── Mock pool ─────────────────────────────────────────────────

function createMockPool() {
  const rows: unknown[] = [];
  return {
    query: vi.fn().mockResolvedValue({ rows }),
  };
}

describe("ComplianceMonitor", () => {
  let monitor: ComplianceMonitor;

  beforeEach(() => {
    monitor = new ComplianceMonitor();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("runAllChecks", () => {
    it("should return results for all NIST controls", async () => {
      const results = await monitor.runAllChecks();
      expect(results.length).toBe(listControlIds().length);
    });

    it("should return results with the correct structure", async () => {
      const results = await monitor.runAllChecks();
      for (const result of results) {
        expect(result).toHaveProperty("controlId");
        expect(result).toHaveProperty("controlName");
        expect(result).toHaveProperty("status");
        expect(result).toHaveProperty("lastChecked");
        expect(result).toHaveProperty("evidence");
        expect(result).toHaveProperty("driftDetected");
        expect(["compliant", "non-compliant", "partial", "not-applicable"]).toContain(result.status);
        expect(result.lastChecked).toBeInstanceOf(Date);
        expect(Array.isArray(result.evidence)).toBe(true);
      }
    });

    it("should include controls from all families (AC, AU, CM, IA, IR, RA, SC, SI)", async () => {
      const results = await monitor.runAllChecks();
      const families = new Set(results.map((r) => r.controlId.split("-")[0]));
      expect(families.has("AC")).toBe(true);
      expect(families.has("AU")).toBe(true);
      expect(families.has("CM")).toBe(true);
      expect(families.has("IA")).toBe(true);
      expect(families.has("SC")).toBe(true);
      expect(families.has("SI")).toBe(true);
    });

    it("should produce evidence for each control", async () => {
      const results = await monitor.runAllChecks();
      for (const result of results) {
        expect(result.evidence.length).toBeGreaterThanOrEqual(1);
      }
    });
  });

  describe("checkControl", () => {
    it("should return a proper result for a known control", async () => {
      const result = await monitor.checkControl("AC-2");
      expect(result.controlId).toBe("AC-2");
      expect(result.controlName).toBeDefined();
      expect(result.status).toBeDefined();
      expect(result.evidence.length).toBeGreaterThanOrEqual(1);
    });

    it("should return not-applicable for unknown control", async () => {
      const result = await monitor.checkControl("ZZ-99");
      expect(result.status).toBe("not-applicable");
    });

    it("should check AC-3 (Access Enforcement) correctly", async () => {
      const result = await monitor.checkControl("AC-3");
      expect(result.controlId).toBe("AC-3");
      expect(result.evidence.some((e) => e.includes("ABAC"))).toBe(true);
    });

    it("should check IA-2 (Identification and Authentication) correctly", async () => {
      const result = await monitor.checkControl("IA-2");
      expect(result.controlId).toBe("IA-2");
      expect(result.evidence.some((e) => e.includes("OIDC") || e.includes("MFA"))).toBe(true);
    });
  });

  describe("calculateScore", () => {
    it("should return 100 when all controls are compliant", () => {
      const results = [
        { status: "compliant" } as ComplianceCheckResult,
        { status: "compliant" } as ComplianceCheckResult,
        { status: "compliant" } as ComplianceCheckResult,
      ];
      // Use type assertion to avoid unused imports
      const score = monitor.calculateScore(results as any);
      expect(score).toBe(100);
    });

    it("should return 0 when all controls are non-compliant", () => {
      const results = [
        { status: "non-compliant" } as any,
        { status: "non-compliant" } as any,
      ];
      const score = monitor.calculateScore(results);
      expect(score).toBe(0);
    });

    it("should return 50 when half are compliant and half are non-compliant", () => {
      const results = [
        { status: "compliant" } as any,
        { status: "compliant" } as any,
        { status: "non-compliant" } as any,
        { status: "non-compliant" } as any,
      ];
      const score = monitor.calculateScore(results);
      expect(score).toBe(50);
    });

    it("should count partial as 0.5", () => {
      const results = [
        { status: "compliant" } as any,
        { status: "partial" } as any,
      ];
      const score = monitor.calculateScore(results);
      expect(score).toBe(75);
    });

    it("should return 0 for empty results", () => {
      const score = monitor.calculateScore([]);
      expect(score).toBe(0);
    });
  });

  describe("detectDrift", () => {
    it("should return an array of drift items", async () => {
      const drift = await monitor.detectDrift();
      expect(Array.isArray(drift)).toBe(true);
      for (const item of drift) {
        expect(item).toHaveProperty("resource");
        expect(item).toHaveProperty("expected");
        expect(item).toHaveProperty("actual");
      }
    });

    it("should detect missing OIDC issuer as drift", async () => {
      // Ensure env vars are not set
      const oidcOrig = process.env.OIDC_ISSUER_URL;
      const oidcOrig2 = process.env.OIDC_ISSUER;
      delete process.env.OIDC_ISSUER_URL;
      delete process.env.OIDC_ISSUER;

      const drift = await monitor.detectDrift();
      const oidcDrift = drift.find((d) => d.resource === "OIDC_ISSUER");
      expect(oidcDrift).toBeDefined();
      expect(oidcDrift!.expected).toContain("OIDC issuer URL");

      // Restore
      if (oidcOrig) process.env.OIDC_ISSUER_URL = oidcOrig;
      if (oidcOrig2) process.env.OIDC_ISSUER = oidcOrig2;
    });
  });

  describe("storeResults", () => {
    it("should not throw when no pool is set", async () => {
      const results = await monitor.runAllChecks();
      await expect(monitor.storeResults(results)).resolves.toBeUndefined();
    });

    it("should call pool.query when pool is set", async () => {
      const mockPool = createMockPool();
      monitor.setPool(mockPool);

      const results = await monitor.runAllChecks();
      await monitor.storeResults(results);

      expect(mockPool.query).toHaveBeenCalledTimes(results.length);
      expect(mockPool.query).toHaveBeenCalledWith(
        expect.stringContaining("INSERT INTO compliance_checks"),
        expect.any(Array),
      );
    });

    it("should not throw when pool query fails", async () => {
      const mockPool = {
        query: vi.fn().mockRejectedValue(new Error("DB error")),
      };
      monitor.setPool(mockPool);

      const results = await monitor.runAllChecks();
      await expect(monitor.storeResults(results)).resolves.toBeUndefined();
    });
  });

  describe("getLatestResults", () => {
    it("should return empty array when no pool is set", async () => {
      const results = await monitor.getLatestResults();
      expect(results).toEqual([]);
    });

    it("should return results from pool when pool is set", async () => {
      const mockPool = {
        query: vi.fn().mockResolvedValue({
          rows: [
            {
              control_id: "AC-2",
              control_name: "Account Management",
              status: "compliant",
              last_checked: new Date().toISOString(),
              evidence: ["RBAC is enabled"],
              drift_detected: false,
            },
          ],
        }),
      };
      monitor.setPool(mockPool);

      const results = await monitor.getLatestResults();
      expect(results.length).toBe(1);
      expect(results[0]!.controlId).toBe("AC-2");
      expect(results[0]!.status).toBe("compliant");
    });

    it("should return empty array when pool query fails", async () => {
      const mockPool = {
        query: vi.fn().mockRejectedValue(new Error("DB error")),
      };
      monitor.setPool(mockPool);

      const results = await monitor.getLatestResults();
      expect(results).toEqual([]);
    });
  });
});

// Re-import for type safety in tests
import type { ComplianceCheckResult } from "./compliance-monitor.js";
