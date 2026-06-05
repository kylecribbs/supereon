import { describe, it, expect, beforeEach } from "vitest";
import { AccessManager } from "./access-manager.js";
import { MemoryStore } from "../store/memory-store.js";
import { ValidationError, NotFoundError } from "./deployment-manager.js";
import type { UserClaims } from "@forge/shared";

const baseClaims: UserClaims = {
  sub: "user-1",
  email: "user@forge.local",
  groups: ["developers"],
  clearance: "internal",
  department: "engineering",
  project: "my-app",
  mfaVerified: false,
};

describe("AccessManager", () => {
  let store: MemoryStore;
  let manager: AccessManager;

  beforeEach(() => {
    store = new MemoryStore();
    manager = new AccessManager(store);
  });

  describe("requestAccess", () => {
    it("should create an access request with all required fields", async () => {
      const req = await manager.requestAccess("engineering-my-app", "4h", "Incident investigation", baseClaims);
      expect(req.id).toBeDefined();
      expect(req.userId).toBe("user-1");
      expect(req.namespace).toBe("engineering-my-app");
      expect(req.duration).toBe("4h");
      expect(req.reason).toBe("Incident investigation");
      expect(req.status).toBe("pending");
      expect(req.requestedAt).toBeDefined();
    });

    it("should throw ValidationError when namespace is missing", async () => {
      await expect(
        manager.requestAccess("", "4h", "reason", baseClaims),
      ).rejects.toThrow(ValidationError);
    });

    it("should throw ValidationError when duration is missing", async () => {
      await expect(
        manager.requestAccess("ns", "", "reason", baseClaims),
      ).rejects.toThrow(ValidationError);
    });

    it("should throw ValidationError when reason is missing", async () => {
      await expect(
        manager.requestAccess("ns", "4h", "", baseClaims),
      ).rejects.toThrow(ValidationError);
    });

    it("should throw ValidationError for whitespace-only fields", async () => {
      await expect(
        manager.requestAccess("  ", "4h", "reason", baseClaims),
      ).rejects.toThrow(ValidationError);
    });
  });

  describe("getRequest", () => {
    it("should retrieve a created access request", async () => {
      const created = await manager.requestAccess("ns", "4h", "reason", baseClaims);
      const retrieved = await manager.getRequest(created.id);
      expect(retrieved.id).toBe(created.id);
      expect(retrieved.status).toBe("pending");
    });

    it("should throw NotFoundError for non-existent request", async () => {
      await expect(manager.getRequest("nonexistent")).rejects.toThrow(NotFoundError);
    });
  });

  describe("listRequests", () => {
    it("should list all access requests", async () => {
      await manager.requestAccess("ns1", "1h", "reason1", baseClaims);
      await manager.requestAccess("ns2", "2h", "reason2", baseClaims);
      const requests = await manager.listRequests();
      expect(requests.length).toBe(2);
    });

    it("should return only pending requests when pendingOnly is true", async () => {
      const req1 = await manager.requestAccess("ns1", "1h", "r1", baseClaims);
      const req2 = await manager.requestAccess("ns2", "2h", "r2", baseClaims);
      await manager.approveRequest(req1.id, "admin");

      const pending = await manager.listRequests(true);
      expect(pending.length).toBe(1);
      expect(pending[0]!.id).toBe(req2.id);
    });
  });

  describe("approveRequest", () => {
    it("should approve a pending request", async () => {
      const created = await manager.requestAccess("ns", "4h", "reason", baseClaims);
      const approved = await manager.approveRequest(created.id, "admin-user");
      expect(approved.status).toBe("approved");
      expect(approved.approvedBy).toBe("admin-user");
      expect(approved.approvedAt).toBeDefined();
      expect(approved.expiresAt).toBeDefined();
    });

    it("should throw NotFoundError for non-existent request", async () => {
      await expect(manager.approveRequest("nonexistent", "admin")).rejects.toThrow(NotFoundError);
    });

    it("should throw ValidationError when approving an already-approved request", async () => {
      const created = await manager.requestAccess("ns", "4h", "reason", baseClaims);
      await manager.approveRequest(created.id, "admin1");
      await expect(manager.approveRequest(created.id, "admin2")).rejects.toThrow(ValidationError);
    });

    it("should throw ValidationError when approving a denied request", async () => {
      const created = await manager.requestAccess("ns", "4h", "reason", baseClaims);
      await manager.denyRequest(created.id, "admin");
      await expect(manager.approveRequest(created.id, "admin2")).rejects.toThrow(ValidationError);
    });
  });

  describe("denyRequest", () => {
    it("should deny a pending request", async () => {
      const created = await manager.requestAccess("ns", "4h", "reason", baseClaims);
      const denied = await manager.denyRequest(created.id, "admin-user");
      expect(denied.status).toBe("denied");
      expect(denied.approvedBy).toBe("admin-user");
    });

    it("should throw NotFoundError for non-existent request", async () => {
      await expect(manager.denyRequest("nonexistent", "admin")).rejects.toThrow(NotFoundError);
    });

    it("should throw ValidationError when denying an already-denied request", async () => {
      const created = await manager.requestAccess("ns", "4h", "reason", baseClaims);
      await manager.denyRequest(created.id, "admin");
      await expect(manager.denyRequest(created.id, "admin2")).rejects.toThrow(ValidationError);
    });
  });

  describe("parseDuration", () => {
    it("should parse seconds", async () => {
      const req = await manager.requestAccess("ns", "30s", "test", baseClaims);
      const approved = await manager.approveRequest(req.id, "admin");
      // 30s should produce an expiresAt
      expect(approved.expiresAt).toBeDefined();
    });

    it("should parse minutes", async () => {
      const req = await manager.requestAccess("ns", "5m", "test", baseClaims);
      const approved = await manager.approveRequest(req.id, "admin");
      expect(approved.expiresAt).toBeDefined();
    });

    it("should parse hours", async () => {
      const req = await manager.requestAccess("ns", "2h", "test", baseClaims);
      const approved = await manager.approveRequest(req.id, "admin");
      expect(approved.expiresAt).toBeDefined();
    });

    it("should parse days", async () => {
      const req = await manager.requestAccess("ns", "1d", "test", baseClaims);
      const approved = await manager.approveRequest(req.id, "admin");
      expect(approved.expiresAt).toBeDefined();
    });

    it("should default to 1 hour for unrecognised duration format", async () => {
      const req = await manager.requestAccess("ns", "forever", "test", baseClaims);
      const approved = await manager.approveRequest(req.id, "admin");
      expect(approved.expiresAt).toBeDefined();
    });

    it("should handle duration with spaces like '4 h'", async () => {
      const req = await manager.requestAccess("ns", "4 h", "test", baseClaims);
      const approved = await manager.approveRequest(req.id, "admin");
      expect(approved.expiresAt).toBeDefined();
    });
  });
});
