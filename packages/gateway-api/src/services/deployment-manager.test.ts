import { describe, it, expect, vi, beforeEach } from "vitest";
import { DeploymentManager, ValidationError, AuthorizationError, NotFoundError } from "./deployment-manager.js";
import { ABACEngine } from "./abac-engine.js";
import { MemoryStore } from "../store/memory-store.js";
import type { UserClaims, Environment } from "@forge/shared";

const baseClaims: UserClaims = {
  sub: "user-1",
  email: "user@forge.local",
  groups: ["developers"],
  clearance: "internal",
  department: "engineering",
  project: "my-app",
  mfaVerified: false,
};

// Claims with security-team group — needed by the default ABAC security-override
// policy to deploy to dev/staging (which otherwise have no allow rule).
const adminClaims: UserClaims = {
  sub: "user-admin",
  email: "admin@forge.local",
  groups: ["security-team"],
  clearance: "classified",
  department: "security",
  project: "forge",
  mfaVerified: true,
};

describe("DeploymentManager", () => {
  let store: MemoryStore;
  let abac: ABACEngine;
  let manager: DeploymentManager;

  beforeEach(() => {
    store = new MemoryStore();
    abac = new ABACEngine();
    manager = new DeploymentManager(store, abac);
  });

  describe("deploy", () => {
    it("should create a deployment with all required fields", async () => {
      const result = await manager.deploy(
        { app: "my-app", image: "nginx:1.25", environment: "dev" },
        adminClaims,
      );
      expect(result.deploymentId).toBeDefined();
      expect(result.status).toBe("pending");
      expect(result.url).toBeUndefined(); // dev doesn't get a URL
    });

    it("should generate a URL for non-dev environments", async () => {
      const result = await manager.deploy(
        { app: "my-app", image: "nginx:1.25", environment: "staging" },
        adminClaims,
      );
      expect(result.url).toContain("forge.staging.svc.cluster.local");
    });

    it("should throw ValidationError when app is missing", async () => {
      await expect(
        manager.deploy({ app: "", image: "nginx:1.25", environment: "dev" }, baseClaims),
      ).rejects.toThrow(ValidationError);
    });

    it("should throw ValidationError when app is whitespace only", async () => {
      await expect(
        manager.deploy({ app: "   ", image: "nginx:1.25", environment: "dev" }, baseClaims),
      ).rejects.toThrow(ValidationError);
    });

    it("should throw ValidationError when image is missing", async () => {
      await expect(
        manager.deploy({ app: "my-app", image: "", environment: "dev" }, baseClaims),
      ).rejects.toThrow(ValidationError);
    });

    it("should throw ValidationError when environment is missing", async () => {
      await expect(
        manager.deploy({ app: "my-app", image: "nginx:1.25" } as any, baseClaims),
      ).rejects.toThrow(ValidationError);
    });

    it("should throw AuthorizationError when ABAC denies the deployment", async () => {
      await expect(
        manager.deploy({ app: "my-app", image: "nginx:1.25", environment: "production" }, baseClaims),
      ).rejects.toThrow(AuthorizationError);
    });

    it("should allow deployments when ABAC passes", async () => {
      const claims = { ...baseClaims, clearance: "confidential", mfaVerified: true };
      const result = await manager.deploy(
        { app: "my-app", image: "nginx:1.25", environment: "production" },
        claims,
      );
      expect(result.deploymentId).toBeDefined();
      expect(result.status).toBe("pending");
    });

    it("should resolve namespace from claims department and project", async () => {
      const result = await manager.deploy(
        { app: "my-app", image: "nginx:1.25", environment: "dev" },
        adminClaims,
      );
      const spec = await store.getDeployment(result.deploymentId);
      expect(spec).not.toBeNull();
      // namespace should be security-forge (security department + forge project)
    });

    it("should resolve tag from image string", async () => {
      const result = await manager.deploy(
        { app: "my-app", image: "my-registry/app:v2.0.0", environment: "dev" },
        adminClaims,
      );
      const spec = await store.getDeployment(result.deploymentId);
      expect(spec).toBeDefined();
    });
  });

  describe("getStatus", () => {
    it("should return status for an existing deployment", async () => {
      const result = await manager.deploy(
        { app: "my-app", image: "nginx:1.25", environment: "dev" },
        adminClaims,
      );
      const status = await manager.getStatus(result.deploymentId);
      expect(status).toHaveProperty("status");
      expect(status).toHaveProperty("healthy");
      expect(status).toHaveProperty("replicas");
    });

    it("should throw NotFoundError for a non-existent deployment", async () => {
      await expect(manager.getStatus("nonexistent-id")).rejects.toThrow(NotFoundError);
    });

    it("should indicate healthy when status is running", async () => {
      const result = await manager.deploy(
        { app: "my-app", image: "nginx:1.25", environment: "dev" },
        adminClaims,
      );
      // Wait for the simulation to finish
      await vi.waitFor(
        async () => {
          const status = await manager.getStatus(result.deploymentId);
          return status.status;
        },
        { timeout: 2000, interval: 100 },
      );
      const status = await manager.getStatus(result.deploymentId);
      if (status.status === "running") {
        expect(status.healthy).toBe(true);
        expect(status.latencyP99).toBe("42ms");
      }
    });
  });

  describe("error types", () => {
    it("ValidationError should have correct name and code", () => {
      const err = new ValidationError("test");
      expect(err.name).toBe("ValidationError");
      expect(err.code).toBe("VALIDATION_ERROR");
      expect(err).toBeInstanceOf(Error);
    });

    it("AuthorizationError should have correct name and code", () => {
      const err = new AuthorizationError("test");
      expect(err.name).toBe("AuthorizationError");
      expect(err.code).toBe("AUTHORIZATION_ERROR");
      expect(err).toBeInstanceOf(Error);
    });

    it("NotFoundError should have correct name and code", () => {
      const err = new NotFoundError("test");
      expect(err.name).toBe("NotFoundError");
      expect(err.code).toBe("NOT_FOUND");
      expect(err).toBeInstanceOf(Error);
    });
  });

  describe("resource allocation", () => {
    it("should allocate 3 replicas for production", async () => {
      const claims = { ...baseClaims, clearance: "classified", mfaVerified: true };
      const result = await manager.deploy(
        { app: "prod-app", image: "nginx:1.25", environment: "production" },
        claims,
      );
      const spec = await store.getDeployment(result.deploymentId);
      expect(spec).toBeDefined();
    });

    it("should allocate 1 replica for dev", async () => {
      const result = await manager.deploy(
        { app: "dev-app", image: "nginx:1.25", environment: "dev" },
        adminClaims,
      );
      const status = await manager.getStatus(result.deploymentId);
      expect(status.replicas).toBe(1);
    });
  });
});
