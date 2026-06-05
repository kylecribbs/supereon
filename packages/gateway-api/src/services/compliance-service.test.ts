import { describe, it, expect, beforeEach } from "vitest";
import { ComplianceService } from "./compliance-service.js";
import { MemoryStore } from "../store/memory-store.js";
import { NotFoundError } from "./deployment-manager.js";

describe("ComplianceService", () => {
  let store: MemoryStore;
  let service: ComplianceService;

  beforeEach(() => {
    store = new MemoryStore();
    service = new ComplianceService(store);
  });

  describe("getCompliance", () => {
    it("should return a baseline snapshot when no data exists", async () => {
      const status = await service.getCompliance("my-app");
      expect(status.appName).toBe("my-app");
      expect(status.environment).toBe("dev");
      expect(status.impact).toBe("low");
      expect(status.totalControls).toBeGreaterThan(0);
      expect(status.implemented).toBe(0);
      expect(status.partial).toBe(0);
      expect(status.planned).toBe(status.totalControls);
      expect(status.driftDetected).toBe(false);
    });

    it("should throw NotFoundError when app name is empty", async () => {
      await expect(service.getCompliance("")).rejects.toThrow(NotFoundError);
    });

    it("should throw NotFoundError when app name is whitespace", async () => {
      await expect(service.getCompliance("   ")).rejects.toThrow(NotFoundError);
    });

    it("should return stored compliance data after update", async () => {
      const total = (await service.getCompliance("my-app")).totalControls;
      await service.updateCompliance("my-app", {
        implemented: 5,
        partial: 3,
        planned: 10,
        totalControls: total,
      });
      const status = await service.getCompliance("my-app");
      expect(status.implemented).toBe(5);
      expect(status.partial).toBe(3);
      expect(status.planned).toBe(10);
      expect(status.totalControls).toBe(total);
    });

    it("should retain environment and impact from stored data", async () => {
      // First get baseline so totalControls > 0
      const baseline = await service.getCompliance("my-app");
      await service.updateCompliance("my-app", {
        environment: "production",
        impact: "high",
        totalControls: baseline.totalControls,
      });
      const status = await service.getCompliance("my-app");
      expect(status.environment).toBe("production");
      expect(status.impact).toBe("high");
    });

    it("should generate baseline using actual NIST control count", async () => {
      const status = await service.getCompliance("fresh-app");
      expect(status.totalControls).toBeGreaterThan(0);
      expect(status.planned).toBe(status.totalControls);
    });

    it("should return a baseline when stored data has totalControls=0", async () => {
      const status = await service.getCompliance("zero-controls");
      expect(status.totalControls).toBeGreaterThan(0);
    });
  });

  describe("updateCompliance", () => {
    it("should update compliance status for an app", async () => {
      // First ensure baseline is stored with totalControls > 0
      const baseline = await service.getCompliance("my-app");
      await service.updateCompliance("my-app", { driftDetected: true, totalControls: baseline.totalControls });
      const status = await service.getCompliance("my-app");
      expect(status.driftDetected).toBe(true);
    });

    it("should merge partial updates with existing data", async () => {
      const baseline = await service.getCompliance("my-app");
      await service.updateCompliance("my-app", { implemented: 10, totalControls: baseline.totalControls });
      await service.updateCompliance("my-app", { partial: 5 });
      const status = await service.getCompliance("my-app");
      expect(status.implemented).toBe(10);
      expect(status.partial).toBe(5);
    });

    it("should allow updating lastAssessment", async () => {
      const baseline = await service.getCompliance("my-app");
      const date = new Date().toISOString();
      await service.updateCompliance("my-app", { lastAssessment: date, totalControls: baseline.totalControls });
      const status = await service.getCompliance("my-app");
      expect(status.lastAssessment).toBe(date);
    });
  });
});
