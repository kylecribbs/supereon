import { describe, it, expect, vi, beforeEach } from "vitest";
import { statusHandler } from "./status.js";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import type { ServerResponse } from "node:http";
import type { UserClaims } from "@forge/shared";
import { MemoryStore } from "../store/memory-store.js";
import { ABACEngine } from "../services/abac-engine.js";
import { DeploymentManager } from "../services/deployment-manager.js";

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

describe("statusHandler", () => {
  let deps: { deploymentManager: DeploymentManager };

  beforeEach(() => {
    const store = new MemoryStore();
    const abac = new ABACEngine();
    deps = { deploymentManager: new DeploymentManager(store, abac) };
  });

  it("should return 200 with status for an existing deployment", async () => {
    const res = makeRes();

      // First create a deployment
      const deployResult = await deps.deploymentManager.deploy(
        { app: "my-app", image: "nginx:1.25", environment: "dev" },
        adminClaims,
      );

    statusHandler(makeReq(), res, null, deps, { id: deployResult.deploymentId });

    await vi.waitFor(() => {
      expect(res.writeHead).toHaveBeenCalled();
    });

    expect(res.writeHead).toHaveBeenCalledWith(200, { "content-type": "application/json" });
    const response = JSON.parse((res.end as ReturnType<typeof vi.fn>).mock.calls[0][0] as string);
    expect(response).toHaveProperty("status");
    expect(response).toHaveProperty("healthy");
    expect(response).toHaveProperty("replicas");
  });

  it("should return 400 when deployment ID is missing", async () => {
    const res = makeRes();
    statusHandler(makeReq(), res, null, deps, { id: "" });

    await vi.waitFor(() => {
      expect(res.writeHead).toHaveBeenCalled();
    });

    expect(res.writeHead).toHaveBeenCalledWith(400, { "content-type": "application/json" });
  });

  it("should return 404 for non-existent deployment", async () => {
    const res = makeRes();
    statusHandler(makeReq(), res, null, deps, { id: "nonexistent-id" });

    await vi.waitFor(() => {
      expect(res.writeHead).toHaveBeenCalled();
    });

    expect(res.writeHead).toHaveBeenCalledWith(404, { "content-type": "application/json" });
  });
});
