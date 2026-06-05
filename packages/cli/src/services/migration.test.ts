import { describe, it, expect, vi, beforeEach } from "vitest";

// ---- hoisted mocks ----
const {
  mockExistsSync,
  mockMkdirSync,
  mockWriteFileSync,
  mockReadFileSync,
  mockReaddirSync,
  mockQuery,
  mockClientQuery,
  mockClientRelease,
  mockPoolEnd,
} = vi.hoisted(() => {
  const mockQuery = vi.fn();
  const mockClientQuery = vi.fn();
  const mockClientRelease = vi.fn();
  const mockPoolEnd = vi.fn(() => Promise.resolve());

  return {
    mockExistsSync: vi.fn(),
    mockMkdirSync: vi.fn(),
    mockWriteFileSync: vi.fn(),
    mockReadFileSync: vi.fn(),
    mockReaddirSync: vi.fn(),
    mockQuery,
    mockClientQuery,
    mockClientRelease,
    mockPoolEnd,
  };
});

vi.mock("node:fs", () => ({
  existsSync: mockExistsSync,
  mkdirSync: mockMkdirSync,
  writeFileSync: mockWriteFileSync,
  readFileSync: mockReadFileSync,
  readdirSync: mockReaddirSync,
}));

// We mock pg so that no real database is needed
// pg mock — each Pool instance gets a fresh connect function
// that returns a client wired to mockClientQuery / mockClientRelease
import type { Pool } from "pg";

function createMockPool(): Pool {
  return {
    query: mockQuery,
    connect: () => Promise.resolve({
      query: mockClientQuery,
      release: mockClientRelease,
    }) as any,
    end: mockPoolEnd,
  } as unknown as Pool;
}

vi.mock("pg", () => {
  const MockPool = vi.fn(createMockPool);
  return { default: { Pool: MockPool }, Pool: MockPool };
});

import { MigrationService } from "./migration.js";

beforeEach(() => {
  vi.resetAllMocks();
  // Default environment: MIGRATIONS_DIR not set, so ./migrations is used
  delete process.env.MIGRATIONS_DIR;
});

describe("MigrationService", () => {
  describe("constructor", () => {
    it("should create a pool with the given database URL", () => {
      const service = new MigrationService("postgres://localhost:5432/test");
      expect(service).toBeInstanceOf(MigrationService);
    });

    it("should use MIGRATIONS_DIR env var when set", () => {
      process.env.MIGRATIONS_DIR = "/custom/migrations";
      const service = new MigrationService("postgres://localhost:5432/test");
      // The dir is private but we can test behaviour via getPendingMigrations
      // which uses readdirSync on the configured directory
      mockExistsSync.mockReturnValue(false);
      mockQuery.mockResolvedValue({ rows: [] });
      service.getPendingMigrations();
      expect(mockReaddirSync).not.toHaveBeenCalled(); // dir doesn't exist
    });
  });

  describe("ensureMigrationsTable", () => {
    it("should execute CREATE TABLE IF NOT EXISTS", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      const service = new MigrationService("postgres://localhost:5432/test");
      await service.ensureMigrationsTable();

      expect(mockQuery).toHaveBeenCalledTimes(1);
      const sql = mockQuery.mock.calls[0][0] as string;
      expect(sql).toContain("CREATE TABLE IF NOT EXISTS schema_migrations");
    });

    it("should propagate query errors", async () => {
      mockQuery.mockRejectedValueOnce(new Error("connection refused"));
      const service = new MigrationService("postgres://localhost:5432/test");
      await expect(service.ensureMigrationsTable()).rejects.toThrow(
        "connection refused",
      );
    });
  });

  describe("generateMigration", () => {
    it("should create the migrations directory if it does not exist", async () => {
      mockExistsSync.mockReturnValue(false);
      mockWriteFileSync.mockReturnValue(undefined);

      const service = new MigrationService("postgres://localhost:5432/test");
      const result = await service.generateMigration("add_users");

      expect(mockMkdirSync).toHaveBeenCalledWith("./migrations", {
        recursive: true,
      });
      expect(result).toContain("add_users.sql");
    });

    it("should create up and down files with correct naming", async () => {
      mockExistsSync.mockReturnValue(true);
      mockWriteFileSync.mockReturnValue(undefined);

      const service = new MigrationService("postgres://localhost:5432/test");
      const result = await service.generateMigration("create_table");

      // Should be something like migrations/20260525_143000_create_table.sql
      expect(result).toMatch(/migrations\/\d{8}_\d{6}_create_table\.sql$/);

      // Write should have been called twice (up + down)
      expect(mockWriteFileSync).toHaveBeenCalledTimes(2);

      // Check the down file was also written
      const downCall = mockWriteFileSync.mock.calls.find(
        ([path]) => (path as string).endsWith("_down.sql"),
      );
      expect(downCall).toBeDefined();
      expect((downCall![0] as string)).toMatch(
        /create_table_down\.sql$/,
      );
    });

    it("should sanitise migration names with special characters", async () => {
      mockExistsSync.mockReturnValue(true);
      mockWriteFileSync.mockReturnValue(undefined);

      const service = new MigrationService("postgres://localhost:5432/test");
      const result = await service.generateMigration("add users! table");

      expect(result).toContain("add_users__table.sql");
    });

    it("should include comment headers in the generated files", async () => {
      mockExistsSync.mockReturnValue(true);
      mockWriteFileSync.mockReturnValue(undefined);

      const service = new MigrationService("postgres://localhost:5432/test");
      await service.generateMigration("add_comments");

      const upContent = mockWriteFileSync.mock.calls[0][1] as string;
      expect(upContent).toContain("-- Migration: add_comments");
      expect(upContent).toContain("-- Write your UP migration SQL here");

      const downContent = mockWriteFileSync.mock.calls[1][1] as string;
      expect(downContent).toContain("-- Migration: add_comments (rollback)");
      expect(downContent).toContain("-- Write your DOWN migration SQL here");
    });
  });

  describe("getAppliedMigrations", () => {
    it("should return rows from schema_migrations table", async () => {
      const fakeRows = [
        { id: 1, name: "001_init", applied_at: new Date("2026-01-01"), batch: 1 },
        { id: 2, name: "002_add_users", applied_at: new Date("2026-01-02"), batch: 1 },
      ];
      mockQuery.mockResolvedValueOnce({ rows: fakeRows });

      const service = new MigrationService("postgres://localhost:5432/test");
      const result = await service.getAppliedMigrations();

      expect(result).toEqual(fakeRows);
      expect(mockQuery).toHaveBeenCalledWith(
        "SELECT id, name, applied_at, batch FROM schema_migrations ORDER BY id ASC",
      );
    });
  });

  describe("getPendingMigrations", () => {
    it("should return only files not yet applied, excluding _down files", async () => {
      // Applied migrations
      mockQuery.mockResolvedValueOnce({
        rows: [
          { id: 1, name: "001_init", applied_at: new Date(), batch: 1 },
        ],
      });
      // Files on disk
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue([
        "001_init.sql",
        "001_init_down.sql",
        "002_add_users.sql",
        "002_add_users_down.sql",
        "003_add_roles.sql",
      ]);

      const service = new MigrationService("postgres://localhost:5432/test");
      const pending = await service.getPendingMigrations();

      // 001_init is applied, 002_add_users and 003_add_roles should be pending
      expect(pending).toEqual(["002_add_users", "003_add_roles"]);
    });

    it("should return empty array when no files on disk", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockExistsSync.mockReturnValue(false); // dir doesn't exist

      const service = new MigrationService("postgres://localhost:5432/test");
      const pending = await service.getPendingMigrations();

      expect(pending).toEqual([]);
    });
  });

  describe("applyMigrations", () => {
    it("should return empty result when no pending migrations", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] }); // getAppliedMigrations
      mockExistsSync.mockReturnValue(false); // migrations dir doesn't exist

      const service = new MigrationService("postgres://localhost:5432/test");
      const result = await service.applyMigrations();

      expect(result).toEqual({ applied: [], errors: [] });
    });

    it("should apply pending migrations in a transaction", async () => {
      // getAppliedMigrations returns empty (nothing applied)
      mockQuery.mockResolvedValueOnce({ rows: [] });
      // directory exists, with pending files
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue([
        "001_init.sql",
        "001_init_down.sql",
        "002_add_users.sql",
      ]);
      // Batch query for next number
      mockQuery.mockResolvedValueOnce({ rows: [{ max: 0 }] });
      // Read file content
      mockReadFileSync
        .mockReturnValueOnce("CREATE TABLE test (id INT);")
        .mockReturnValueOnce("CREATE TABLE users (id INT);");

      // Client query results: BEGIN, batch, first migration, INSERT, second, INSERT, COMMIT
      mockClientQuery
        .mockResolvedValueOnce(undefined) // BEGIN
        .mockResolvedValueOnce({ rows: [{ max: 0 }] }) // batch number query
        .mockResolvedValueOnce(undefined) // 001_init SQL
        .mockResolvedValueOnce(undefined) // INSERT for 001_init
        .mockResolvedValueOnce(undefined) // 002_add_users SQL
        .mockResolvedValueOnce(undefined) // INSERT for 002_add_users
        .mockResolvedValueOnce(undefined); // COMMIT

      const service = new MigrationService("postgres://localhost:5432/test");
      const result = await service.applyMigrations();

      expect(result.applied).toEqual(["001_init", "002_add_users"]);
      expect(result.errors).toEqual([]);
      expect(mockClientRelease).toHaveBeenCalled();
      // Should have been a transaction
      expect(mockClientQuery.mock.calls[0][0]).toBe("BEGIN");
      const lastCall =
        mockClientQuery.mock.calls[
          mockClientQuery.mock.calls.length - 1
        ];
      expect(lastCall[0]).toBe("COMMIT");
    });

    it("should rollback on error", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] }); // getAppliedMigrations
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(["001_init.sql"]);
      mockQuery.mockResolvedValueOnce({ rows: [{ max: 0 }] }); // batch
      mockReadFileSync.mockReturnValueOnce("INVALID SQL");

      mockClientQuery
        .mockResolvedValueOnce(undefined) // BEGIN
        .mockResolvedValueOnce({ rows: [{ max: 0 }] }) // batch query inside transaction
        .mockRejectedValueOnce(new Error("Syntax error")); // SQL execution fails

      const service = new MigrationService("postgres://localhost:5432/test");
      const result = await service.applyMigrations();

      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toContain("001_init");
      expect(mockClientRelease).toHaveBeenCalled();
    });
  });

  describe("rollback", () => {
    it("should return empty result when no batches to rollback", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] }); // no batches

      const service = new MigrationService("postgres://localhost:5432/test");
      const result = await service.rollback();

      expect(result).toEqual({ rolled_back: [], errors: [] });
    });

    it("should rollback the last batch using _down files", async () => {
      process.env.MIGRATIONS_DIR = "/tmp/test_migrations_rollback";

      // pool.query returns:
      // 1st call — batch number
      mockQuery.mockResolvedValueOnce({ rows: [{ batch: 2 }] });
      // 2nd call — migrations in that batch
      mockQuery.mockResolvedValueOnce({
        rows: [
          { id: 4, name: "004_add_indexes", applied_at: new Date(), batch: 2 },
          { id: 3, name: "003_add_roles", applied_at: new Date(), batch: 2 },
        ],
      });

      // pool.connect is already wired by the pg mock factory to return a
      // client whose .query is mockClientQuery and .release is mockClientRelease

      mockExistsSync.mockReturnValue(true);
      mockReadFileSync
        .mockReturnValueOnce("DROP TABLE roles;")
        .mockReturnValueOnce("DROP INDEX idx_users;");

      mockClientQuery
        .mockResolvedValueOnce(undefined) // BEGIN
        .mockResolvedValueOnce(undefined) // 004_add_indexes down SQL (reverse order)
        .mockResolvedValueOnce(undefined) // DELETE for 004
        .mockResolvedValueOnce(undefined) // 003_add_roles down SQL
        .mockResolvedValueOnce(undefined) // DELETE for 003
        .mockResolvedValueOnce(undefined); // COMMIT

      const service = new MigrationService("postgres://localhost:5432/test");
      const result = await service.rollback();

      expect(mockQuery.mock.calls.length).toBe(2);
      expect(mockClientQuery.mock.calls.length).toBe(6);

      expect(result.rolled_back).toEqual([
        "004_add_indexes",
        "003_add_roles",
      ]);
      expect(result.errors).toEqual([]);
      expect(mockClientQuery.mock.calls[0][0]).toBe("BEGIN");
      const lastCall =
        mockClientQuery.mock.calls[mockClientQuery.mock.calls.length - 1];
      expect(lastCall[0]).toBe("COMMIT");
    });
  });

  describe("close", () => {
    it("should end the pool", async () => {
      mockPoolEnd.mockResolvedValueOnce(undefined);
      const service = new MigrationService("postgres://localhost:5432/test");
      await service.close();
      expect(mockPoolEnd).toHaveBeenCalled();
    });
  });
});
