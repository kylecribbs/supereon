import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { auditLogsHandler, auditExportHandler } from "./audit.js";
import { setAuditPool } from "../middleware/audit.js";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import type { ServerResponse } from "node:http";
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

function makeRes(): ServerResponse {
  return {
    writeHead: vi.fn().mockReturnThis(),
    end: vi.fn().mockReturnThis(),
    headersSent: false,
  } as unknown as ServerResponse;
}

function makeReq(url: string, claims: UserClaims = baseClaims): AuthenticatedRequest {
  return {
    url,
    claims,
    method: "GET",
  } as unknown as AuthenticatedRequest;
}

describe("auditLogsHandler", () => {
  beforeEach(() => {
    // Default mock pool with data
    const mockPool = {
      query: vi.fn().mockResolvedValue({
        rows: [
          {
            timestamp: "2025-06-01T00:00:00.000Z",
            user_id: "user-1",
            action: "GET /gateway/status/:id",
            resource: "abc-123",
            result: "success",
            details: {},
            source_ip: "127.0.0.1",
          },
          {
            timestamp: "2025-06-02T00:00:00.000Z",
            user_id: "user-2",
            action: "POST /gateway/deploy",
            resource: "/gateway/deploy",
            result: "failure",
            details: { error: "auth failed" },
            source_ip: "10.0.0.1",
          },
        ],
      }),
    };
    setAuditPool(mockPool);
  });

  afterEach(() => {
    setAuditPool(null);
    vi.restoreAllMocks();
  });

  it("should return 200 with audit entries", async () => {
    const res = makeRes();
    const req = makeReq("/gateway/audit/logs");

    auditLogsHandler(req, res, null, null, {});

    await vi.waitFor(() => {
      expect(res.writeHead).toHaveBeenCalled();
    });

    expect(res.writeHead).toHaveBeenCalledWith(200, { "content-type": "application/json" });
    const response = JSON.parse((res.end as ReturnType<typeof vi.fn>).mock.calls[0][0] as string);
    expect(response).toHaveProperty("entries");
    expect(response).toHaveProperty("count");
    expect(response.count).toBe(2);
  });

  it("should support userId filter", async () => {
    const res = makeRes();
    const req = makeReq("/gateway/audit/logs?userId=user-1");

    auditLogsHandler(req, res, null, null, {});

    await vi.waitFor(() => {
      expect(res.writeHead).toHaveBeenCalled();
    });

    expect(res.writeHead).toHaveBeenCalledWith(200, { "content-type": "application/json" });
  });

  it("should support date range filter", async () => {
    const res = makeRes();
    const req = makeReq("/gateway/audit/logs?from=2025-01-01&to=2025-12-31");

    auditLogsHandler(req, res, null, null, {});

    await vi.waitFor(() => {
      expect(res.writeHead).toHaveBeenCalled();
    });

    expect(res.writeHead).toHaveBeenCalledWith(200, { "content-type": "application/json" });
  });

  it("should handle empty results gracefully", async () => {
    setAuditPool({
      query: vi.fn().mockResolvedValue({ rows: [] }),
    });

    const res = makeRes();
    const req = makeReq("/gateway/audit/logs");

    auditLogsHandler(req, res, null, null, {});

    await vi.waitFor(() => {
      expect(res.writeHead).toHaveBeenCalled();
    });

    const response = JSON.parse((res.end as ReturnType<typeof vi.fn>).mock.calls[0][0] as string);
    expect(response.count).toBe(0);
    expect(response.entries).toEqual([]);
  });

  it("should handle errors gracefully - returns empty results", async () => {
    setAuditPool({
      query: vi.fn().mockRejectedValue(new Error("DB error")),
    });

    const res = makeRes();
    const req = makeReq("/gateway/audit/logs");

    auditLogsHandler(req, res, null, null, {});

    await vi.waitFor(() => {
      expect(res.writeHead).toHaveBeenCalled();
    });

    expect(res.writeHead).toHaveBeenCalledWith(200, { "content-type": "application/json" });
    const response = JSON.parse((res.end as ReturnType<typeof vi.fn>).mock.calls[0][0] as string);
    expect(response.count).toBe(0);
  });
});

describe("auditExportHandler", () => {
  beforeEach(() => {
    const mockPool = {
      query: vi.fn().mockResolvedValue({
        rows: [
          {
            timestamp: "2025-06-01T00:00:00.000Z",
            user_id: "user-1",
            action: "GET /test",
            resource: "test-resource",
            result: "success",
            details: {},
            source_ip: "127.0.0.1",
          },
        ],
      }),
    };
    setAuditPool(mockPool);
  });

  afterEach(() => {
    setAuditPool(null);
    vi.restoreAllMocks();
  });

  it("should return 400 when from/to are missing", async () => {
    const res = makeRes();
    const req = makeReq("/gateway/audit/export");

    auditExportHandler(req, res, null, null, {});

    await vi.waitFor(() => {
      expect(res.writeHead).toHaveBeenCalled();
    });

    expect(res.writeHead).toHaveBeenCalledWith(400, { "content-type": "application/json" });
  });

  it("should export as JSON by default", async () => {
    const res = makeRes();
    const req = makeReq("/gateway/audit/export?from=2025-01-01&to=2025-12-31");

    auditExportHandler(req, res, null, null, {});

    await vi.waitFor(() => {
      expect(res.writeHead).toHaveBeenCalled();
    });

    expect(res.writeHead).toHaveBeenCalledWith(200, { "content-type": "application/json" });
    const data = (res.end as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(() => JSON.parse(data)).not.toThrow();
  });

  it("should export as CSV when format=csv", async () => {
    const res = makeRes();
    const req = makeReq("/gateway/audit/export?from=2025-01-01&to=2025-12-31&format=csv");

    auditExportHandler(req, res, null, null, {});

    await vi.waitFor(() => {
      expect(res.writeHead).toHaveBeenCalled();
    });

    expect(res.writeHead).toHaveBeenCalledWith(200, { "content-type": "text/csv" });
    const data = (res.end as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(data).toContain("timestamp,userId");
  });

  it("should handle empty results for export", async () => {
    setAuditPool({
      query: vi.fn().mockResolvedValue({ rows: [] }),
    });

    const res = makeRes();
    const req = makeReq("/gateway/audit/export?from=2025-01-01&to=2025-12-31");

    auditExportHandler(req, res, null, null, {});

    await vi.waitFor(() => {
      expect(res.writeHead).toHaveBeenCalled();
    });

    const data = (res.end as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(JSON.parse(data)).toEqual([]);
  });
});
