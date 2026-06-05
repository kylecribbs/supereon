import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  requestAccessHandler,
  listAccessRequestsHandler,
  approveAccessRequestHandler,
} from "./access.js";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import type { ServerResponse } from "node:http";
import type { UserClaims } from "@forge/shared";
import { GatewayDependencies } from "../server.js";
import { MemoryStore } from "../store/memory-store.js";
import { ABACEngine } from "../services/abac-engine.js";
import { DeploymentManager } from "../services/deployment-manager.js";
import { AccessManager } from "../services/access-manager.js";
import { ComplianceService } from "../services/compliance-service.js";
import { SSPService } from "../services/ssp-service.js";
import { ModelService } from "../services/model-service.js";

const devClaims: UserClaims = {
  sub: "user-dev",
  email: "dev@test.com",
  groups: ["developers"],
  clearance: "internal",
  department: "engineering",
  project: "test-app",
  mfaVerified: false,
};

const adminClaims: UserClaims = {
  sub: "user-admin",
  email: "admin@test.com",
  groups: ["security-team"],
  clearance: "classified",
  department: "security",
  project: "forge",
  mfaVerified: true,
};

function makeDeps(): GatewayDependencies {
  const store = new MemoryStore();
  const abac = new ABACEngine();
  return {
    deploymentManager: new DeploymentManager(store, abac),
    accessManager: new AccessManager(store),
    complianceService: new ComplianceService(store),
    sspService: new SSPService("/tmp/forge/ssp-route-test"),
    modelService: new ModelService(store),
    abacEngine: abac,
  };
}

function makeRes(): ServerResponse {
  return {
    writeHead: vi.fn().mockReturnThis(),
    end: vi.fn().mockReturnThis(),
    headersSent: false,
  } as unknown as ServerResponse;
}

function makeReq(claims: UserClaims, url = "/gateway/access-requests"): AuthenticatedRequest {
  return { claims, url, headers: { host: "localhost" } } as unknown as AuthenticatedRequest;
}

describe("access route handlers", () => {
  let deps: GatewayDependencies;

  beforeEach(() => {
    deps = makeDeps();
  });

  describe("requestAccessHandler", () => {
    it("should return 201 with created access request", async () => {
      const res = makeRes();
      const body = { namespace: "engineering-my-app", duration: "4h", reason: "Bug fix" };

      requestAccessHandler(makeReq(devClaims), res, body, deps, {});

      await vi.waitFor(() => {
        expect(res.writeHead).toHaveBeenCalled();
      });

      expect(res.writeHead).toHaveBeenCalledWith(201, { "content-type": "application/json" });
      const response = JSON.parse((res.end as ReturnType<typeof vi.fn>).mock.calls[0][0] as string);
      expect(response.status).toBe("pending");
      expect(response.userId).toBe("user-dev");
    });

    it("should return 400 when namespace is missing", async () => {
      const res = makeRes();
      const body = { duration: "4h", reason: "Bug fix" };

      requestAccessHandler(makeReq(devClaims), res, body, deps, {});

      await vi.waitFor(() => {
        expect(res.writeHead).toHaveBeenCalled();
      });

      expect(res.writeHead).toHaveBeenCalledWith(400, { "content-type": "application/json" });
    });
  });

  describe("listAccessRequestsHandler", () => {
    it("should list all requests for admin users", async () => {
      const res = makeRes();
      // Create a request first
      await deps.accessManager.requestAccess("ns1", "1h", "test", devClaims);

      listAccessRequestsHandler(makeReq(adminClaims), res, null, deps, {});

      await vi.waitFor(() => {
        expect(res.writeHead).toHaveBeenCalled();
      });

      expect(res.writeHead).toHaveBeenCalledWith(200, { "content-type": "application/json" });
      const response = JSON.parse((res.end as ReturnType<typeof vi.fn>).mock.calls[0][0] as string);
      expect(Array.isArray(response)).toBe(true);
    });

    it("should filter to only own requests for non-admin users", async () => {
      const res = makeRes();
      await deps.accessManager.requestAccess("ns1", "1h", "test", devClaims);
      await deps.accessManager.requestAccess("ns2", "2h", "test", { ...devClaims, sub: "other-user" });

      listAccessRequestsHandler(makeReq(devClaims), res, null, deps, {});

      await vi.waitFor(() => {
        expect(res.writeHead).toHaveBeenCalled();
      });

      const response = JSON.parse((res.end as ReturnType<typeof vi.fn>).mock.calls[0][0] as string);
      for (const req of response) {
        expect(req.userId).toBe("user-dev");
      }
    });

    it("should filter to pending only when query param is set", async () => {
      const res = makeRes();
      const req1 = await deps.accessManager.requestAccess("ns1", "1h", "test", devClaims);
      await deps.accessManager.requestAccess("ns2", "2h", "test2", devClaims);
      await deps.accessManager.approveRequest(req1.id, "admin");

      const url = "/gateway/access-requests?pending=true";
      listAccessRequestsHandler(makeReq(adminClaims, url), res, null, deps, {});

      await vi.waitFor(() => {
        expect(res.writeHead).toHaveBeenCalled();
      });

      const response = JSON.parse((res.end as ReturnType<typeof vi.fn>).mock.calls[0][0] as string);
      expect(response.length).toBe(1);
      expect(response[0]!.status).toBe("pending");
    });
  });

  describe("approveAccessRequestHandler", () => {
    it("should approve a pending request for admin", async () => {
      const res = makeRes();
      const created = await deps.accessManager.requestAccess("ns", "4h", "test", devClaims);

      approveAccessRequestHandler(
        makeReq(adminClaims),
        res,
        { action: "approve" },
        deps,
        { id: created.id },
      );

      await vi.waitFor(() => {
        expect(res.writeHead).toHaveBeenCalled();
      });

      expect(res.writeHead).toHaveBeenCalledWith(200, { "content-type": "application/json" });
      const response = JSON.parse((res.end as ReturnType<typeof vi.fn>).mock.calls[0][0] as string);
      expect(response.status).toBe("approved");
    });

    it("should deny a pending request for admin", async () => {
      const res = makeRes();
      const created = await deps.accessManager.requestAccess("ns", "4h", "test", devClaims);

      approveAccessRequestHandler(
        makeReq(adminClaims),
        res,
        { action: "deny" },
        deps,
        { id: created.id },
      );

      await vi.waitFor(() => {
        expect(res.writeHead).toHaveBeenCalled();
      });

      expect(res.writeHead).toHaveBeenCalledWith(200, { "content-type": "application/json" });
      const response = JSON.parse((res.end as ReturnType<typeof vi.fn>).mock.calls[0][0] as string);
      expect(response.status).toBe("denied");
    });

    it("should return 403 for non-admin users", async () => {
      const res = makeRes();
      approveAccessRequestHandler(
        makeReq(devClaims),
        res,
        { action: "approve" },
        deps,
        { id: "some-id" },
      );

      await vi.waitFor(() => {
        expect(res.writeHead).toHaveBeenCalled();
      });

      expect(res.writeHead).toHaveBeenCalledWith(403, { "content-type": "application/json" });
    });

    it("should return 400 when request ID is missing", async () => {
      const res = makeRes();
      approveAccessRequestHandler(
        makeReq(adminClaims),
        res,
        { action: "approve" },
        deps,
        { id: "" },
      );

      await vi.waitFor(() => {
        expect(res.writeHead).toHaveBeenCalled();
      });

      expect(res.writeHead).toHaveBeenCalledWith(400, { "content-type": "application/json" });
    });
  });
});
