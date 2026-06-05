import { describe, it, expect, vi, beforeEach } from "vitest";
import { deployHandler } from "./deploy.js";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import type { ServerResponse } from "node:http";
import type { GatewayDependencies } from "../server.js";
import { MemoryStore } from "../store/memory-store.js";
import { ABACEngine } from "../services/abac-engine.js";
import { DeploymentManager } from "../services/deployment-manager.js";
import { AccessManager } from "../services/access-manager.js";
import { ComplianceService } from "../services/compliance-service.js";
import { SSPService } from "../services/ssp-service.js";
import { ModelService } from "../services/model-service.js";
import type { UserClaims } from "@forge/shared";

const baseClaims: UserClaims = {
  sub: "user-1",
  email: "user@test.com",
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
    sspService: new SSPService("/tmp/forge/ssp-routes-test"),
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

function makeReq(claims: UserClaims = baseClaims): AuthenticatedRequest {
  return { claims } as unknown as AuthenticatedRequest;
}

describe("deployHandler", () => {
  let deps: GatewayDependencies;
  let res: ServerResponse;

  beforeEach(() => {
    deps = makeDeps();
    res = makeRes();
  });

  it("should return 201 with deployment result on success", async () => {
    const body = { app: "my-app", image: "nginx:1.25", environment: "dev" };
    deployHandler(makeReq(adminClaims), res, body, deps, {});

    // Wait for async handler
    await vi.waitFor(() => {
      expect(res.writeHead).toHaveBeenCalled();
    });

    expect(res.writeHead).toHaveBeenCalledWith(201, { "content-type": "application/json" });
    const response = JSON.parse((res.end as ReturnType<typeof vi.fn>).mock.calls[0][0] as string);
    expect(response).toHaveProperty("deploymentId");
    expect(response.status).toBe("pending");
  });

  it("should return 400 for validation error", async () => {
    const body = { image: "nginx:1.25", environment: "dev" }; // missing app
    deployHandler(makeReq(), res, body, deps, {});

    await vi.waitFor(() => {
      expect(res.writeHead).toHaveBeenCalled();
    });

    expect(res.writeHead).toHaveBeenCalledWith(400, { "content-type": "application/json" });
  });

  it("should return 403 for authorization error", async () => {
    const body = { app: "my-app", image: "nginx:1.25", environment: "production" };
    deployHandler(makeReq(), res, body, deps, {});

    await vi.waitFor(() => {
      expect(res.writeHead).toHaveBeenCalled();
    });

    expect(res.writeHead).toHaveBeenCalledWith(403, { "content-type": "application/json" });
  });

  it("should pass claims from request to deployment manager", async () => {
    const body = { app: "my-app", image: "nginx:1.25", environment: "dev" };
    const req = makeReq(baseClaims);
    const spy = vi.spyOn(deps.deploymentManager, "deploy");

    deployHandler(req, res, body, deps, {});

    await vi.waitFor(() => {
      expect(spy).toHaveBeenCalled();
    });

    expect(spy).toHaveBeenCalledWith(body, baseClaims);
  });
});
