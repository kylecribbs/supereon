import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { auditLogger, setAuditPool } from "./audit.js";

// ── Mock pool ─────────────────────────────────────────────────

function createMockPool() {
  const rows: unknown[] = [];
  return {
    query: vi.fn().mockImplementation((_sql: string, _params?: unknown[]) => {
      return Promise.resolve({ rows });
    }),
  };
}

// ── Capture stderr for fallback tests ─────────────────────────

function captureStderr(fn: () => Promise<void>): Promise<string> {
  const chunks: string[] = [];
  const origWrite = process.stderr.write;
  // Use a writer mock
  const mockWrite = vi.fn((chunk: string) => {
    chunks.push(chunk);
    return true;
  });
  process.stderr.write = mockWrite as any;

  return fn().finally(() => {
    process.stderr.write = origWrite;
  }).then(() => chunks.join(""));
}

describe("AuditLogger", () => {
  beforeEach(() => {
    setAuditPool(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("log", () => {
    it("should write to PG when pool is set", async () => {
      const mockPool = createMockPool();
      setAuditPool(mockPool);

      await auditLogger.log({
        userId: "user-1",
        action: "GET /gateway/status/:id",
        resource: "abc-123",
        result: "success",
        details: { method: "GET" },
        sourceIp: "127.0.0.1",
      });

      expect(mockPool.query).toHaveBeenCalledTimes(1);
      expect(mockPool.query).toHaveBeenCalledWith(
        expect.stringContaining("INSERT INTO audit_gateway_requests"),
        expect.arrayContaining(["user-1", "GET /gateway/status/:id", "abc-123", "success"]),
      );
    });

    it("should fall back to stderr when no pool is set", async () => {
      const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);

      await auditLogger.log({
        userId: "user-1",
        action: "GET /test",
        resource: "test-resource",
        result: "success",
        details: {},
        sourceIp: "127.0.0.1",
      });

      expect(stderrSpy).toHaveBeenCalled();
      const output = (stderrSpy.mock.calls[0][0] as string);
      expect(output).toContain("user-1");
      expect(output).toContain("GET /test");
      expect(output).toContain("audit");

      stderrSpy.mockRestore();
    });

    it("should fall back to stderr when PG query fails", async () => {
      const mockPool = {
        query: vi.fn().mockRejectedValue(new Error("Connection refused")),
      };
      setAuditPool(mockPool);
      const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);

      await auditLogger.log({
        userId: "user-1",
        action: "GET /fail",
        resource: "fail-resource",
        result: "failure",
        details: { error: "test" },
        sourceIp: "10.0.0.1",
      });

      expect(stderrSpy).toHaveBeenCalled();
      stderrSpy.mockRestore();
    });

    it("should not throw when called without pool", async () => {
      await expect(
        auditLogger.log({
          userId: "anon",
          action: "GET /health",
          resource: "/health",
          result: "success",
          details: {},
          sourceIp: "",
        }),
      ).resolves.toBeUndefined();
    });
  });

  describe("query", () => {
    it("should return empty array when no pool is set", async () => {
      const results = await auditLogger.query({ userId: "test" });
      expect(results).toEqual([]);
    });

    it("should return results from pool", async () => {
      const mockPool = {
        query: vi.fn().mockResolvedValue({
          rows: [
            {
              timestamp: new Date().toISOString(),
              user_id: "user-1",
              action: "GET /test",
              resource: "test",
              result: "success",
              details: {},
              source_ip: "127.0.0.1",
            },
          ],
        }),
      };
      setAuditPool(mockPool);

      const results = await auditLogger.query({ userId: "user-1" });
      expect(results.length).toBe(1);
      expect(results[0]!.userId).toBe("user-1");
      expect(results[0]!.action).toBe("GET /test");
      expect(results[0]!.result).toBe("success");
    });

    it("should apply query filters correctly", async () => {
      const mockPool = {
        query: vi.fn().mockResolvedValue({ rows: [] }),
      };
      setAuditPool(mockPool);

      await auditLogger.query({
        from: new Date("2025-01-01"),
        to: new Date("2025-12-31"),
        userId: "admin",
        action: "POST /gateway/deploy",
      });

      expect(mockPool.query).toHaveBeenCalledWith(
        expect.stringContaining("WHERE"),
        expect.arrayContaining([
          expect.stringContaining("2025-01-01"),
          expect.stringContaining("2025-12-31"),
          "admin",
          "POST /gateway/deploy",
        ]),
      );
    });

    it("should return empty array when pool query fails", async () => {
      const mockPool = {
        query: vi.fn().mockRejectedValue(new Error("DB error")),
      };
      setAuditPool(mockPool);

      const results = await auditLogger.query({ userId: "test" });
      expect(results).toEqual([]);
    });
  });

  describe("export", () => {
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
              details: { key: "value" },
              source_ip: "127.0.0.1",
            },
          ],
        }),
      };
      setAuditPool(mockPool);
    });

    it("should export as JSON", async () => {
      const data = await auditLogger.export("json", {
        from: new Date("2025-01-01"),
        to: new Date("2025-12-31"),
      });

      expect(typeof data).toBe("string");
      const parsed = JSON.parse(data);
      expect(Array.isArray(parsed)).toBe(true);
      expect(parsed.length).toBe(1);
      expect(parsed[0]!.userId).toBe("user-1");
    });

    it("should export as CSV", async () => {
      const data = await auditLogger.export("csv", {
        from: new Date("2025-01-01"),
        to: new Date("2025-12-31"),
      });

      expect(typeof data).toBe("string");
      expect(data).toContain("timestamp,userId,action,resource,result,sourceIp");
      expect(data).toContain("user-1");
      expect(data).toContain("GET /test");
    });

    it("should handle empty results for export", async () => {
      setAuditPool({
        query: vi.fn().mockResolvedValue({ rows: [] }),
      });

      const jsonData = await auditLogger.export("json", {
        from: new Date("2025-01-01"),
        to: new Date("2025-12-31"),
      });
      expect(JSON.parse(jsonData)).toEqual([]);

      const csvData = await auditLogger.export("csv", {
        from: new Date("2025-01-01"),
        to: new Date("2025-12-31"),
      });
      expect(csvData).toContain("timestamp,userId");
    });
  });
});
