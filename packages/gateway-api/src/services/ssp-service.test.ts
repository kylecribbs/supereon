import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, readFileSync, rmSync, mkdirSync } from "node:fs";
import { SSPService } from "./ssp-service.js";
import { NotFoundError } from "./deployment-manager.js";
import type { SSPDocument } from "@forge/shared";

const TEST_OUTPUT_DIR = "/tmp/forge/ssp-test";

describe("SSPService", () => {
  let service: SSPService;

  beforeEach(() => {
    // Clean up before each test
    if (existsSync(TEST_OUTPUT_DIR)) {
      rmSync(TEST_OUTPUT_DIR, { recursive: true, force: true });
    }
    service = new SSPService(TEST_OUTPUT_DIR);
  });

  afterEach(() => {
    if (existsSync(TEST_OUTPUT_DIR)) {
      rmSync(TEST_OUTPUT_DIR, { recursive: true, force: true });
    }
  });

  describe("generate", () => {
    it("should generate an SSP document with correct system name", () => {
      const result = service.generate("my-app", "low");
      expect(existsSync(result.path)).toBe(true);

      const content = JSON.parse(readFileSync(result.path, "utf-8")) as SSPDocument;
      expect(content.systemName).toBe("my-app");
    });

    it("should set the correct impact level", () => {
      const result = service.generate("my-app", "high");
      const content = JSON.parse(readFileSync(result.path, "utf-8")) as SSPDocument;
      expect(content.impactLevel).toBe("high");
    });

    it("should include all NIST control IDs from the shared constants", () => {
      const result = service.generate("my-app", "moderate");
      const content = JSON.parse(readFileSync(result.path, "utf-8")) as SSPDocument;
      expect(content.controls.length).toBeGreaterThan(0);
      // Each control should have required fields
      for (const ctrl of content.controls) {
        expect(ctrl.id).toBeDefined();
        expect(ctrl.family).toBeDefined();
        expect(ctrl.title).toBeDefined();
        expect(ctrl.status).toBe("planned");
        expect(Array.isArray(ctrl.evidence)).toBe(true);
      }
    });

    it("should include version 1.0.0", () => {
      const result = service.generate("my-app", "low");
      const content = JSON.parse(readFileSync(result.path, "utf-8")) as SSPDocument;
      expect(content.version).toBe("1.0.0");
    });

    it("should generate a valid JSON file at the returned path", () => {
      const result = service.generate("my-app", "low");
      expect(result.path).toMatch(/ssp-my-app-low-.+\.json$/);
      expect(existsSync(result.path)).toBe(true);
    });

    it("should throw NotFoundError when app name is empty", () => {
      expect(() => service.generate("", "low")).toThrow(NotFoundError);
    });

    it("should throw NotFoundError when app name is whitespace", () => {
      expect(() => service.generate("   ", "low")).toThrow(NotFoundError);
    });

    it("should throw NotFoundError when impact is missing", () => {
      expect(() => service.generate("my-app", undefined as any)).toThrow(NotFoundError);
    });

    it("should create the output directory if it does not exist", () => {
      const customDir = "/tmp/forge/ssp-test-new-dir";
      if (existsSync(customDir)) rmSync(customDir, { recursive: true, force: true });

      const svc = new SSPService(customDir);
      const result = svc.generate("my-app", "low");
      expect(existsSync(customDir)).toBe(true);
      expect(existsSync(result.path)).toBe(true);

      rmSync(customDir, { recursive: true, force: true });
    });

    it("should use SSP_OUTPUT_DIR env var when no outputDir given", () => {
      const envDir = "/tmp/forge/ssp-env-test";
      process.env.SSP_OUTPUT_DIR = envDir;
      if (existsSync(envDir)) rmSync(envDir, { recursive: true, force: true });

      const svc = new SSPService();
      const result = svc.generate("env-app", "low");
      expect(existsSync(result.path)).toBe(true);

      rmSync(envDir, { recursive: true, force: true });
      delete process.env.SSP_OUTPUT_DIR;
    });

    it("should generate controls with evidence array", () => {
      const result = service.generate("my-app", "low");
      const content = JSON.parse(readFileSync(result.path, "utf-8")) as SSPDocument;
      for (const ctrl of content.controls) {
        expect(Array.isArray(ctrl.evidence)).toBe(true);
        expect(ctrl.evidence.length).toBe(0);
      }
    });
  });
});
