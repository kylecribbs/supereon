import { describe, it, expect, vi, beforeEach } from "vitest";
import { Command } from "commander";

// ---- hoisted mocks for services ----
const {
  mockLoadForgeConfig,
  mockSaveForgeConfig,
  mockGetProjectRoot,
  mockMigrationService,
  mockEncryptionService,
} = vi.hoisted(() => {
  const mockMigrationService = {
    generateMigration: vi.fn(),
    ensureMigrationsTable: vi.fn(),
    getAppliedMigrations: vi.fn(),
    getPendingMigrations: vi.fn(),
    applyMigrations: vi.fn(),
    rollback: vi.fn(),
    close: vi.fn(),
  };

  const mockEncryptionService = {
    generateEncryptColumnMigration: vi.fn(),
    close: vi.fn(),
  };

  return {
    mockLoadForgeConfig: vi.fn(),
    mockSaveForgeConfig: vi.fn(),
    mockGetProjectRoot: vi.fn(),
    mockMigrationService: vi.fn(() => mockMigrationService),
    mockEncryptionService: vi.fn(() => mockEncryptionService),
  };
});

vi.mock("../services/config.js", () => ({
  loadForgeConfig: mockLoadForgeConfig,
  saveForgeConfig: mockSaveForgeConfig,
  getProjectRoot: mockGetProjectRoot,
}));

vi.mock("../services/migration.js", () => ({
  MigrationService: mockMigrationService,
}));

vi.mock("../services/encryption.js", () => ({
  EncryptionService: mockEncryptionService,
}));

import { registerDbCommand } from "./db.js";

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.DATABASE_URL;
  delete process.env.MIGRATIONS_DIR;

  mockGetProjectRoot.mockReturnValue("/project");
  mockLoadForgeConfig.mockReturnValue({
    metadata: { name: "my-app" },
    spec: { data: [] },
  });
});

function createTestProgram(): Command {
  const program = new Command();
  registerDbCommand(program);
  return program;
}

describe("registerDbCommand", () => {
  it("should register the db command group", () => {
    const program = createTestProgram();
    const cmd = program.commands.find((c) => c.name() === "db");
    expect(cmd).toBeDefined();
  });

  // ---- shell ----
  describe("db shell", () => {
    it("should register the shell subcommand", () => {
      const program = createTestProgram();
      const db = program.commands.find((c) => c.name() === "db")!;
      const shell = db.commands.find((c) => c.name() === "shell");
      expect(shell).toBeDefined();
      expect(shell!.description()).toBe(
        "Open an interactive psql shell to the app database",
      );
    });
  });

  // ---- migrate ----
  describe("db migrate", () => {
    it("should register the migrate subcommand", () => {
      const program = createTestProgram();
      const db = program.commands.find((c) => c.name() === "db")!;
      const migrate = db.commands.find((c) => c.name() === "migrate");
      expect(migrate).toBeDefined();
      expect(migrate!.description()).toBe("Generate a new migration file");
    });
  });

  // ---- migrate:apply ----
  describe("db migrate:apply", () => {
    it("should register the migrate:apply subcommand", () => {
      const program = createTestProgram();
      const db = program.commands.find((c) => c.name() === "db")!;
      const cmd = db.commands.find((c) => c.name() === "migrate:apply");
      expect(cmd).toBeDefined();
      expect(cmd!.description()).toBe("Apply all pending migrations");
    });

    it("should error when DATABASE_URL is not set", async () => {
      const exitSpy = vi
        .spyOn(process, "exit")
        .mockImplementation(((_code?: number) => undefined) as any);

      const program = createTestProgram();
      await program.parseAsync(["node", "test", "db", "migrate:apply"]);

      expect(exitSpy).toHaveBeenCalledWith(1);
      exitSpy.mockRestore();
    });
  });

  // ---- migrate:rollback ----
  describe("db migrate:rollback", () => {
    it("should register the migrate:rollback subcommand", () => {
      const program = createTestProgram();
      const db = program.commands.find((c) => c.name() === "db")!;
      const cmd = db.commands.find((c) => c.name() === "migrate:rollback");
      expect(cmd).toBeDefined();
      expect(cmd!.description()).toBe("Rollback the last batch of migrations");
    });
  });

  // ---- encrypt-column ----
  describe("db encrypt-column", () => {
    it("should register the encrypt-column subcommand", () => {
      const program = createTestProgram();
      const db = program.commands.find((c) => c.name() === "db")!;
      const cmd = db.commands.find(
        (c) => c.name() === "encrypt-column",
      );
      expect(cmd).toBeDefined();
      expect(cmd!.description()).toBe(
        "Generate an encryption migration for a column",
      );
    });

    it("should accept table.column argument", () => {
      const program = createTestProgram();
      const db = program.commands.find((c) => c.name() === "db")!;
      const cmd = db.commands.find(
        (c) => c.name() === "encrypt-column",
      )!;
      // It should have an argument defined — Commander stores them in _args
      expect((cmd as any)._args.length).toBeGreaterThan(0);
      expect((cmd as any)._args.some((a: any) => a.name() === "table.column")).toBe(true);
    });

    it("should error with invalid table.column format", async () => {
      const exitSpy = vi
        .spyOn(process, "exit")
        .mockImplementation(((_code?: number) => undefined) as any);

      const program = createTestProgram();
      await program.parseAsync([
        "node",
        "test",
        "db",
        "encrypt-column",
        "invalidformat",
      ]);

      expect(exitSpy).toHaveBeenCalledWith(1);
      exitSpy.mockRestore();
    });

    it("should call EncryptionService when format is valid", async () => {
      process.env.DATABASE_URL = "postgres://localhost:5432/test";
      mockMigrationService().generateMigration.mockResolvedValue(
        "/project/migrations/20260525_143000_encrypt_users_email.sql",
      );
      mockEncryptionService().generateEncryptColumnMigration.mockResolvedValue([
        "-- UP SQL",
        "-- DOWN SQL",
      ]);

      const exitSpy = vi
        .spyOn(process, "exit")
        .mockImplementation(((_code?: number) => undefined) as any);

      const program = createTestProgram();
      await program.parseAsync([
        "node",
        "test",
        "db",
        "encrypt-column",
        "users.email",
      ]);

      expect(mockEncryptionService().generateEncryptColumnMigration).toHaveBeenCalledWith(
        "users",
        "email",
        "app.encryption_key",
      );
      expect(mockSaveForgeConfig).toHaveBeenCalled();

      exitSpy.mockRestore();
    });
  });

  // ---- status ----
  describe("db status", () => {
    it("should register the status subcommand", () => {
      const program = createTestProgram();
      const db = program.commands.find((c) => c.name() === "db")!;
      const cmd = db.commands.find((c) => c.name() === "status");
      expect(cmd).toBeDefined();
      expect(cmd!.description()).toBe(
        "Show applied and pending migrations",
      );
    });

    it("should error when DATABASE_URL is not set", async () => {
      const exitSpy = vi
        .spyOn(process, "exit")
        .mockImplementation(((_code?: number) => undefined) as any);

      const program = createTestProgram();
      await program.parseAsync(["node", "test", "db", "status"]);

      expect(exitSpy).toHaveBeenCalledWith(1);
      exitSpy.mockRestore();
    });

    it("should call MigrationService methods when DATABASE_URL is set", async () => {
      process.env.DATABASE_URL = "postgres://localhost:5432/test";
      mockMigrationService().ensureMigrationsTable.mockResolvedValue(undefined);
      mockMigrationService().getAppliedMigrations.mockResolvedValue([]);
      mockMigrationService().getPendingMigrations.mockResolvedValue([]);

      const program = createTestProgram();
      await program.parseAsync(["node", "test", "db", "status"]);

      expect(mockMigrationService().ensureMigrationsTable).toHaveBeenCalled();
      expect(mockMigrationService().getAppliedMigrations).toHaveBeenCalled();
      expect(mockMigrationService().getPendingMigrations).toHaveBeenCalled();
      expect(mockMigrationService().close).toHaveBeenCalled();
    });
  });
});
