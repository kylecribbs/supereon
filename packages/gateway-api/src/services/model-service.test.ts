import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, writeFileSync, unlinkSync, mkdirSync, rmSync } from "node:fs";
import { ModelService } from "./model-service.js";
import { MemoryStore } from "../store/memory-store.js";
import type { Environment } from "@forge/shared";

const TEST_CONFIG_DIR = "/tmp/forge/model-test";
const TEST_CONFIG_PATH = `${TEST_CONFIG_DIR}/model-registry.yaml`;

function validYamlConfig(): string {
  return `
apiVersion: forge.sh/v1
kind: ModelRegistry
spec:
  environments:
    dev:
      models:
        - name: gpt-4o-mini
          provider: openai
          version: "1.0"
          runtime: openai
    staging:
      models:
        - name: gpt-4o
          provider: openai
          version: "1.0"
          runtime: openai
    production:
      models:
        - name: gpt-4o
          provider: openai
          version: "1.0"
          runtime: openai
`;
}

describe("ModelService", () => {
  let store: MemoryStore;

  beforeEach(() => {
    store = new MemoryStore();
    if (!existsSync(TEST_CONFIG_DIR)) {
      mkdirSync(TEST_CONFIG_DIR, { recursive: true });
    }
  });

  afterEach(() => {
    if (existsSync(TEST_CONFIG_PATH)) {
      unlinkSync(TEST_CONFIG_PATH);
    }
  });

  describe("getAllModels", () => {
    it("should return models grouped by environment when config exists", () => {
      writeFileSync(TEST_CONFIG_PATH, validYamlConfig(), "utf-8");
      const service = new ModelService(store, TEST_CONFIG_PATH);
      const models = service.getAllModels();

      expect(models.dev).toHaveLength(1);
      expect(models.dev[0]!.name).toBe("gpt-4o-mini");
      expect(models.staging).toHaveLength(1);
      expect(models.staging[0]!.name).toBe("gpt-4o");
      expect(models.production).toHaveLength(1);
      expect(models.production[0]!.name).toBe("gpt-4o");
    });

    it("should return empty arrays when config file does not exist", () => {
      const service = new ModelService(store, "/nonexistent/path.yaml");
      const models = service.getAllModels();
      expect(models.dev).toEqual([]);
      expect(models.staging).toEqual([]);
      expect(models.production).toEqual([]);
    });

    it("should return empty arrays when environments are empty in config", () => {
      const yaml = `
apiVersion: forge.sh/v1
kind: ModelRegistry
spec:
  environments:
    dev:
      models: []
    staging:
      models: []
    production:
      models: []
`;
      writeFileSync(TEST_CONFIG_PATH, yaml, "utf-8");
      const service = new ModelService(store, TEST_CONFIG_PATH);
      const models = service.getAllModels();
      expect(models.dev).toEqual([]);
      expect(models.staging).toEqual([]);
      expect(models.production).toEqual([]);
    });

    it("should always return dev, staging, and production keys", () => {
      const service = new ModelService(store, "/nonexistent");
      const models = service.getAllModels();
      expect(models).toHaveProperty("dev");
      expect(models).toHaveProperty("staging");
      expect(models).toHaveProperty("production");
    });
  });

  describe("getModelsForEnvironment", () => {
    it("should return models for a specific environment", () => {
      writeFileSync(TEST_CONFIG_PATH, validYamlConfig(), "utf-8");
      const service = new ModelService(store, TEST_CONFIG_PATH);
      const stagingModels = service.getModelsForEnvironment("staging");
      expect(stagingModels).toHaveLength(1);
      expect(stagingModels[0]!.name).toBe("gpt-4o");
    });

    it("should return empty array for environment with no models", () => {
      const service = new ModelService(store, "/nonexistent");
      const models = service.getModelsForEnvironment("production");
      expect(models).toEqual([]);
    });
  });

  describe("config validation", () => {
    it("should throw on invalid apiVersion", () => {
      const yaml = `
apiVersion: v1
kind: ModelRegistry
spec:
  environments:
    dev: { models: [] }
    staging: { models: [] }
    production: { models: [] }
`;
      writeFileSync(TEST_CONFIG_PATH, yaml, "utf-8");
      const service = new ModelService(store, TEST_CONFIG_PATH);
      expect(() => service.getAllModels()).toThrow(
        'Invalid model registry: expected apiVersion "forge.sh/v1" and kind "ModelRegistry"',
      );
    });

    it("should throw on invalid kind", () => {
      const yaml = `
apiVersion: forge.sh/v1
kind: ConfigMap
spec:
  environments:
    dev: { models: [] }
    staging: { models: [] }
    production: { models: [] }
`;
      writeFileSync(TEST_CONFIG_PATH, yaml, "utf-8");
      const service = new ModelService(store, TEST_CONFIG_PATH);
      expect(() => service.getAllModels()).toThrow(
        'Invalid model registry: expected apiVersion "forge.sh/v1" and kind "ModelRegistry"',
      );
    });

    it("should throw on null parsed registry", () => {
      writeFileSync(TEST_CONFIG_PATH, "null", "utf-8");
      const service = new ModelService(store, TEST_CONFIG_PATH);
      expect(() => service.getAllModels()).toThrow(
        'Invalid model registry: expected apiVersion "forge.sh/v1" and kind "ModelRegistry"',
      );
    });
  });

  describe("caching", () => {
    it("should cache the registry after first load", () => {
      writeFileSync(TEST_CONFIG_PATH, validYamlConfig(), "utf-8");
      const service = new ModelService(store, TEST_CONFIG_PATH);

      // First load
      const before = service.getAllModels();
      expect(before.dev).toHaveLength(1);

      // Change the file on disk
      const modifiedYaml = `
apiVersion: forge.sh/v1
kind: ModelRegistry
spec:
  environments:
    dev:
      models:
        - name: gpt-5
          provider: openai
          version: "2.0"
          runtime: openai
    staging: { models: [] }
    production: { models: [] }
`;
      writeFileSync(TEST_CONFIG_PATH, modifiedYaml, "utf-8");

      // Should still return cached result
      const after = service.getAllModels();
      expect(after.dev[0]!.name).toBe("gpt-4o-mini");
    });
  });
});
