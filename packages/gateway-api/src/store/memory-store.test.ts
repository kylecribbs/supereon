import { describe, it, expect, beforeEach } from "vitest";
import { MemoryStore } from "./memory-store.js";
import type { DeploymentSpec, AccessRequest, ComplianceStatus, Environment } from "@forge/shared";

describe("MemoryStore", () => {
  let store: MemoryStore;

  beforeEach(() => {
    store = new MemoryStore();
  });

  describe("deployment CRUD", () => {
    const baseSpec: DeploymentSpec = {
      appName: "my-app",
      image: "nginx:1.25",
      tag: "1.25",
      environment: "dev",
      namespace: "engineering-my-app",
      replicas: 1,
      resources: { cpu: "1", memory: "2Gi" },
      claims: {
        sub: "user-1",
        email: "user@forge.local",
        groups: ["developers"],
        clearance: "internal",
        department: "engineering",
        project: "my-app",
        mfaVerified: false,
      },
    };

    it("should create a deployment with generated ID", async () => {
      const result = await store.createDeployment(baseSpec);
      expect(result.deploymentId).toBeDefined();
      expect(result.appName).toBe("my-app");
      expect(result.status).toBe("pending");
      expect(result.createdAt).toBeDefined();
      expect(result.updatedAt).toBeDefined();
    });

    it("should retrieve a created deployment by ID", async () => {
      const created = await store.createDeployment(baseSpec);
      const retrieved = await store.getDeployment(created.deploymentId);
      expect(retrieved).not.toBeNull();
      expect(retrieved!.deploymentId).toBe(created.deploymentId);
    });

    it("should return null for non-existent deployment", async () => {
      const result = await store.getDeployment("nonexistent");
      expect(result).toBeNull();
    });

    it("should update a deployment", async () => {
      const created = await store.createDeployment(baseSpec);
      await store.updateDeployment(created.deploymentId, { status: "running" });
      const updated = await store.getDeployment(created.deploymentId);
      expect(updated!.status).toBe("running");
      expect(updated!.updatedAt).not.toBe(created.updatedAt);
    });

    it("should throw when updating non-existent deployment", async () => {
      await expect(store.updateDeployment("nonexistent", { status: "running" })).rejects.toThrow(
        "Deployment not found: nonexistent",
      );
    });

    it("should list all deployments", async () => {
      await store.createDeployment(baseSpec);
      await store.createDeployment({ ...baseSpec, appName: "other-app" });
      const all = await store.listDeployments();
      expect(all.length).toBe(2);
    });

    it("should filter deployments by app name", async () => {
      await store.createDeployment(baseSpec);
      await store.createDeployment({ ...baseSpec, appName: "other-app" });
      const filtered = await store.listDeployments("my-app");
      expect(filtered.length).toBe(1);
      expect(filtered[0]!.appName).toBe("my-app");
    });

    it("should return empty list when no deployments match filter", async () => {
      const result = await store.listDeployments("nonexistent");
      expect(result).toEqual([]);
    });
  });

  describe("access request CRUD", () => {
    it("should create an access request", async () => {
      const req = await store.createAccessRequest({
        userId: "user-1",
        namespace: "engineering-my-app",
        duration: "4h",
        reason: "Incident investigation",
      });
      expect(req.id).toBeDefined();
      expect(req.status).toBe("pending");
      expect(req.requestedAt).toBeDefined();
    });

    it("should retrieve a created access request", async () => {
      const created = await store.createAccessRequest({
        userId: "user-1",
        namespace: "ns",
        duration: "1h",
        reason: "test",
      });
      const retrieved = await store.getAccessRequest(created.id);
      expect(retrieved).not.toBeNull();
      expect(retrieved!.id).toBe(created.id);
    });

    it("should return null for non-existent access request", async () => {
      const result = await store.getAccessRequest("nonexistent");
      expect(result).toBeNull();
    });

    it("should list access requests ordered by requestedAt descending", async () => {
      const req1 = await store.createAccessRequest({
        userId: "user-1", namespace: "ns1", duration: "1h", reason: "r1",
      });
      const req2 = await store.createAccessRequest({
        userId: "user-2", namespace: "ns2", duration: "2h", reason: "r2",
      });
      const all = await store.listAccessRequests();
      expect(all.length).toBe(2);
      // Most recent first
      expect(all[0]!.userId).toBe("user-2");
    });

    it("should filter pending access requests", async () => {
      const req1 = await store.createAccessRequest({
        userId: "user-1", namespace: "ns1", duration: "1h", reason: "r1",
      });
      const req2 = await store.createAccessRequest({
        userId: "user-2", namespace: "ns2", duration: "2h", reason: "r2",
      });
      await store.updateAccessRequest(req1.id, { status: "approved" });

      const pending = await store.listAccessRequests(true);
      expect(pending.length).toBe(1);
      expect(pending[0]!.id).toBe(req2.id);
    });

    it("should update an access request", async () => {
      const created = await store.createAccessRequest({
        userId: "user-1", namespace: "ns", duration: "1h", reason: "test",
      });
      await store.updateAccessRequest(created.id, { status: "approved", approvedBy: "admin" });
      const updated = await store.getAccessRequest(created.id);
      expect(updated!.status).toBe("approved");
      expect(updated!.approvedBy).toBe("admin");
    });

    it("should throw when updating non-existent access request", async () => {
      await expect(
        store.updateAccessRequest("nonexistent", { status: "approved" }),
      ).rejects.toThrow("Access request not found: nonexistent");
    });
  });

  describe("compliance CRUD", () => {
    it("should return default compliance status when no data stored", async () => {
      const status = await store.getComplianceStatus("my-app");
      expect(status.appName).toBe("my-app");
      expect(status.environment).toBe("dev");
      expect(status.impact).toBe("low");
      expect(status.totalControls).toBe(0);
      expect(status.driftDetected).toBe(false);
    });

    it("should update compliance status", async () => {
      await store.updateComplianceStatus("my-app", {
        implemented: 10,
        totalControls: 20,
      });
      const status = await store.getComplianceStatus("my-app");
      expect(status.implemented).toBe(10);
      expect(status.totalControls).toBe(20);
    });

    it("should merge partial compliance updates", async () => {
      await store.updateComplianceStatus("my-app", { implemented: 5 });
      await store.updateComplianceStatus("my-app", { partial: 3 });
      const status = await store.getComplianceStatus("my-app");
      expect(status.implemented).toBe(5);
      expect(status.partial).toBe(3);
    });

    it("should preserve existing fields on update", async () => {
      await store.updateComplianceStatus("my-app", { environment: "production", impact: "high" });
      const status = await store.getComplianceStatus("my-app");
      expect(status.environment).toBe("production");
      expect(status.impact).toBe("high");
    });
  });
});
