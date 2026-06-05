/**
 * Tests for the PostgreSQL database service.
 *
 * These tests mock pg.Pool to avoid requiring an actual database.
 * They verify the schema initialization, pool lifecycle, and error
 * handling paths.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Must mock before importing the module under test
const mockQuery = vi.fn();
const mockConnect = vi.fn();
const mockEnd = vi.fn();
const mockRelease = vi.fn();

vi.mock("pg", () => ({
  default: {
    Pool: vi.fn().mockImplementation(() => ({
      query: mockQuery,
      connect: mockConnect,
      end: mockEnd,
    })),
  },
}));

describe("Database Service", () => {
  let database: typeof import("./database.js");

  beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();

    // Set up mock connect to return a client with .release()
    mockConnect.mockResolvedValue({ release: mockRelease });

    database = await import("./database.js");
  });

  afterEach(() => {
    delete process.env.AUDIT_DB_URL;
  });

  // -----------------------------------------------------------------------
  // isPostgresConfigured
  // -----------------------------------------------------------------------
  describe("isPostgresConfigured", () => {
    it("returns false when AUDIT_DB_URL is not set", () => {
      delete process.env.AUDIT_DB_URL;
      expect(database.isPostgresConfigured()).toBe(false);
    });

    it("returns true when AUDIT_DB_URL is set", () => {
      process.env.AUDIT_DB_URL = "postgres://user:pass@localhost:5432/db";
      expect(database.isPostgresConfigured()).toBe(true);
    });
  });

  // -----------------------------------------------------------------------
  // getPool
  // -----------------------------------------------------------------------
  describe("getPool", () => {
    it("throws when AUDIT_DB_URL is not configured", () => {
      delete process.env.AUDIT_DB_URL;
      expect(() => database.getPool()).toThrow("AUDIT_DB_URL not configured");
    });

    it("creates and returns a pool when AUDIT_DB_URL is set", () => {
      process.env.AUDIT_DB_URL = "postgres://user:pass@localhost:5432/db";
      const pool = database.getPool();
      expect(pool).toBeDefined();
      // Calling getPool again returns the same instance (singleton)
      const pool2 = database.getPool();
      expect(pool2).toBe(pool);
    });
  });

  // -----------------------------------------------------------------------
  // isDatabaseAvailable
  // -----------------------------------------------------------------------
  describe("isDatabaseAvailable", () => {
    it("returns true when connection succeeds", async () => {
      process.env.AUDIT_DB_URL = "postgres://user:pass@localhost:5432/db";
      mockConnect.mockResolvedValue({ release: mockRelease });
      const result = await database.isDatabaseAvailable();
      expect(result).toBe(true);
      expect(mockConnect).toHaveBeenCalledTimes(1);
      expect(mockRelease).toHaveBeenCalledTimes(1);
    });

    it("returns false when connection fails", async () => {
      process.env.AUDIT_DB_URL = "postgres://user:pass@localhost:5432/db";
      mockConnect.mockRejectedValue(new Error("Connection refused"));
      const result = await database.isDatabaseAvailable();
      expect(result).toBe(false);
    });
  });

  // -----------------------------------------------------------------------
  // initializeSchema
  // -----------------------------------------------------------------------
  describe("initializeSchema", () => {
    it("creates all three tables", async () => {
      process.env.AUDIT_DB_URL = "postgres://user:pass@localhost:5432/db";
      mockQuery.mockResolvedValue({ rows: [] });

      await database.initializeSchema();

      // Should have called query once with the full schema SQL
      expect(mockQuery).toHaveBeenCalledTimes(1);
      const sql = mockQuery.mock.calls[0][0] as string;
      expect(sql).toContain("CREATE TABLE IF NOT EXISTS model_proxy_requests");
      expect(sql).toContain("CREATE TABLE IF NOT EXISTS model_proxy_costs");
      expect(sql).toContain("CREATE TABLE IF NOT EXISTS model_proxy_rate_limits");
    });

    it("throws when AUDIT_DB_URL is not configured", async () => {
      delete process.env.AUDIT_DB_URL;
      await expect(database.initializeSchema()).rejects.toThrow("AUDIT_DB_URL not configured");
    });
  });

  // -----------------------------------------------------------------------
  // closePool
  // -----------------------------------------------------------------------
  describe("closePool", () => {
    it("closes the pool when it exists", async () => {
      process.env.AUDIT_DB_URL = "postgres://user:pass@localhost:5432/db";
      database.getPool(); // Initialize the pool
      mockEnd.mockResolvedValue(undefined);

      await database.closePool();
      expect(mockEnd).toHaveBeenCalledTimes(1);
    });

    it("does nothing when pool is null", async () => {
      delete process.env.AUDIT_DB_URL;
      await database.closePool();
      expect(mockEnd).not.toHaveBeenCalled();
    });
  });
});
