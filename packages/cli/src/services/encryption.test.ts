import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { mockQuery, mockPoolEnd } = vi.hoisted(() => ({
  mockQuery: vi.fn(),
  mockPoolEnd: vi.fn(() => Promise.resolve()),
}));

vi.mock("pg", () => {
  const MockPool = vi.fn(() => ({
    query: mockQuery,
    end: mockPoolEnd,
  }));
  return { default: { Pool: MockPool }, Pool: MockPool };
});

import { EncryptionService } from "./encryption.js";

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("EncryptionService", () => {
  describe("generateEncryptColumnMigration", () => {
    it("should generate UP SQL with ALTER TABLE and UPDATE", async () => {
      const service = new EncryptionService("postgres://localhost:5432/test");
      const [upSql, downSql] = await service.generateEncryptColumnMigration(
        "users",
        "email",
      );

      // UP checks
      expect(upSql).toContain('ALTER TABLE "users" ADD COLUMN "email_encrypted" BYTEA;');
      expect(upSql).toContain(
        'SET "email_encrypted" = pgp_sym_encrypt("email"::text, current_setting(\'app.encryption_key\'))',
      );
      expect(upSql).toContain("-- Encrypt column");
    });

    it("should generate DOWN SQL with DROP COLUMN", async () => {
      const service = new EncryptionService("postgres://localhost:5432/test");
      const [, downSql] = await service.generateEncryptColumnMigration(
        "users",
        "email",
      );

      expect(downSql).toContain(
        'ALTER TABLE "users" DROP COLUMN IF EXISTS "email_encrypted";',
      );
    });

    it("should accept a custom key reference", async () => {
      const service = new EncryptionService("postgres://localhost:5432/test");
      const [upSql] = await service.generateEncryptColumnMigration(
        "secrets",
        "api_key",
        "app.custom_key",
      );

      expect(upSql).toContain(
        "current_setting('app.custom_key')",
      );
      expect(upSql).toContain('ALTER TABLE "secrets"');
      expect(upSql).toContain('"api_key_encrypted"');
    });

    it("should use default key when none provided", async () => {
      const service = new EncryptionService("postgres://localhost:5432/test");
      const [upSql] = await service.generateEncryptColumnMigration(
        "users",
        "ssn",
      );

      expect(upSql).toContain("current_setting('app.encryption_key')");
    });

    it("should generate up/down as a tuple of two strings", async () => {
      const service = new EncryptionService("postgres://localhost:5432/test");
      const result = await service.generateEncryptColumnMigration(
        "t1",
        "c1",
      );

      expect(Array.isArray(result)).toBe(true);
      expect(result).toHaveLength(2);
      expect(typeof result[0]).toBe("string");
      expect(typeof result[1]).toBe("string");
      expect(result[0]).not.toBe(result[1]);
    });
  });

  describe("close", () => {
    it("should end the pool", async () => {
      mockPoolEnd.mockResolvedValueOnce(undefined);
      const service = new EncryptionService("postgres://localhost:5432/test");
      await service.close();
      expect(mockPoolEnd).toHaveBeenCalled();
    });
  });
});
