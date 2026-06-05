/**
 * Tests for the model registry service using temporary YAML files.
 */
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { ModelRegistryService } from "./model-registry.js";

function createTempYaml(content: string): string {
  const dir = mkdtempSync(join(tmpdir(), "model-registry-test-"));
  const filePath = join(dir, "model-registry.yaml");
  writeFileSync(filePath, content, "utf-8");
  return filePath;
}

function cleanupTemp(path: string): void {
  try {
    rmSync(join(path, ".."), { recursive: true, force: true });
  } catch {
    // ignore cleanup errors
  }
}

const validYaml = `
apiVersion: forge.sh/v1
kind: ModelRegistry
spec:
  environments:
    dev:
      models:
        - name: gpt-4
          provider: openai
          enabled: true
          rateLimit: 60
          costPerTokenInput: 0.00001
          costPerTokenOutput: 0.00003
          approvedFor: ["dev"]
        - name: claude-3-opus
          provider: anthropic
          enabled: true
          rateLimit: 30
          approvedFor: ["dev", "staging"]
    staging:
      models:
        - name: gpt-4
          provider: openai
          enabled: true
          rateLimit: 100
          approvedFor: ["staging", "production"]
        - name: llama3
          provider: ollama
          enabled: false
          rateLimit: 50
`;

describe("ModelRegistryService", () => {
  let registry: ModelRegistryService;
  let configPath: string;

  afterEach(() => {
    if (configPath) {
      cleanupTemp(configPath);
    }
  });

  // -----------------------------------------------------------------------
  // load — valid YAML
  // -----------------------------------------------------------------------
  it("loads a valid model registry YAML file", async () => {
    configPath = createTempYaml(validYaml);
    registry = new ModelRegistryService(configPath);
    await registry.load();
    expect(registry.isLoaded()).toBe(true);
  });

  // -----------------------------------------------------------------------
  // load — file not found
  // -----------------------------------------------------------------------
  it("handles missing file gracefully (logs warning, returns empty)", async () => {
    registry = new ModelRegistryService("/tmp/nonexistent-registry.yaml");
    await registry.load();
    expect(registry.isLoaded()).toBe(true);
    const models = registry.listModels("dev");
    expect(models).toEqual([]);
  });

  // -----------------------------------------------------------------------
  // load — invalid format (wrong apiVersion)
  // -----------------------------------------------------------------------
  it("throws on invalid YAML format (wrong apiVersion)", async () => {
    configPath = createTempYaml(`
apiVersion: v1
kind: ModelRegistry
spec:
  environments:
    dev:
      models: []
    `);
    registry = new ModelRegistryService(configPath);
    await expect(registry.load()).rejects.toThrow(/Invalid model registry format/);
  });

  it("throws on invalid YAML format (wrong kind)", async () => {
    configPath = createTempYaml(`
apiVersion: forge.sh/v1
kind: ConfigMap
spec:
  environments:
    dev:
      models: []
    `);
    registry = new ModelRegistryService(configPath);
    await expect(registry.load()).rejects.toThrow(/Invalid model registry format/);
  });

  // -----------------------------------------------------------------------
  // load — missing spec.environments
  // -----------------------------------------------------------------------
  it("throws on missing spec.environments", async () => {
    configPath = createTempYaml(`
apiVersion: forge.sh/v1
kind: ModelRegistry
spec: {}
    `);
    registry = new ModelRegistryService(configPath);
    await expect(registry.load()).rejects.toThrow(/missing spec.environments/);
  });

  // -----------------------------------------------------------------------
  // getModel
  // -----------------------------------------------------------------------
  it("getModel returns a model entry for a valid env+name", async () => {
    configPath = createTempYaml(validYaml);
    registry = new ModelRegistryService(configPath);
    await registry.load();
    const model = registry.getModel("gpt-4", "dev");
    expect(model).not.toBeNull();
    expect(model!.name).toBe("gpt-4");
    expect(model!.provider).toBe("openai");
    expect(model!.rateLimit).toBe(60);
  });

  it("getModel returns null for unknown model", async () => {
    configPath = createTempYaml(validYaml);
    registry = new ModelRegistryService(configPath);
    await registry.load();
    const model = registry.getModel("nonexistent-model", "dev");
    expect(model).toBeNull();
  });

  it("getModel returns null for unknown environment", async () => {
    configPath = createTempYaml(validYaml);
    registry = new ModelRegistryService(configPath);
    await registry.load();
    const model = registry.getModel("gpt-4", "production");
    expect(model).toBeNull();
  });

  // -----------------------------------------------------------------------
  // listModels
  // -----------------------------------------------------------------------
  it("listModels returns all models for an environment", async () => {
    configPath = createTempYaml(validYaml);
    registry = new ModelRegistryService(configPath);
    await registry.load();
    const models = registry.listModels("dev");
    expect(models.length).toBe(2);
    expect(models.map((m) => m.name)).toContain("gpt-4");
    expect(models.map((m) => m.name)).toContain("claude-3-opus");
  });

  it("listModels returns empty array for unknown environment", async () => {
    configPath = createTempYaml(validYaml);
    registry = new ModelRegistryService(configPath);
    await registry.load();
    const models = registry.listModels("production" as "dev");
    expect(models).toEqual([]);
  });

  // -----------------------------------------------------------------------
  // getProvider
  // -----------------------------------------------------------------------
  it("getProvider returns the provider for a model", async () => {
    configPath = createTempYaml(validYaml);
    registry = new ModelRegistryService(configPath);
    await registry.load();
    const provider = registry.getProvider("gpt-4", "dev");
    expect(provider).toBe("openai");
  });

  it("getProvider throws for unknown model", async () => {
    configPath = createTempYaml(validYaml);
    registry = new ModelRegistryService(configPath);
    await registry.load();
    expect(() => registry.getProvider("unknown", "dev")).toThrow(/not found in registry/);
  });

  // -----------------------------------------------------------------------
  // isModelEnabled
  // -----------------------------------------------------------------------
  it("isModelEnabled returns true for enabled model in allowed env", async () => {
    configPath = createTempYaml(validYaml);
    registry = new ModelRegistryService(configPath);
    await registry.load();
    expect(registry.isModelEnabled("gpt-4", "dev")).toBe(true);
  });

  it("isModelEnabled returns false for disabled model", async () => {
    configPath = createTempYaml(validYaml);
    registry = new ModelRegistryService(configPath);
    await registry.load();
    expect(registry.isModelEnabled("llama3", "staging")).toBe(false);
  });

  it("isModelEnabled returns false for model not approved for env", async () => {
    configPath = createTempYaml(validYaml);
    registry = new ModelRegistryService(configPath);
    await registry.load();
    // claude-3-opus is approvedFor: ["dev", "staging"], not production
    expect(registry.isModelEnabled("claude-3-opus", "production")).toBe(false);
  });

  it("isModelEnabled returns false for unknown model", async () => {
    configPath = createTempYaml(validYaml);
    registry = new ModelRegistryService(configPath);
    await registry.load();
    expect(registry.isModelEnabled("unknown", "dev")).toBe(false);
  });

  // -----------------------------------------------------------------------
  // getModelCosts
  // -----------------------------------------------------------------------
  it("getModelCosts returns cost per token for a model", async () => {
    configPath = createTempYaml(validYaml);
    registry = new ModelRegistryService(configPath);
    await registry.load();
    const costs = registry.getModelCosts("gpt-4", "dev");
    expect(costs.costPerTokenInput).toBe(0.00001);
    expect(costs.costPerTokenOutput).toBe(0.00003);
  });

  it("getModelCosts returns zeros for unknown model", async () => {
    configPath = createTempYaml(validYaml);
    registry = new ModelRegistryService(configPath);
    await registry.load();
    const costs = registry.getModelCosts("unknown", "dev");
    expect(costs.costPerTokenInput).toBe(0);
    expect(costs.costPerTokenOutput).toBe(0);
  });

  // -----------------------------------------------------------------------
  // getRateLimit
  // -----------------------------------------------------------------------
  it("getRateLimit returns the configured rate limit", async () => {
    configPath = createTempYaml(validYaml);
    registry = new ModelRegistryService(configPath);
    await registry.load();
    expect(registry.getRateLimit("gpt-4", "dev")).toBe(60);
  });

  it("getRateLimit returns default of 60 for unknown model", async () => {
    configPath = createTempYaml(validYaml);
    registry = new ModelRegistryService(configPath);
    await registry.load();
    expect(registry.getRateLimit("unknown", "dev")).toBe(60);
  });

  // -----------------------------------------------------------------------
  // reload
  // -----------------------------------------------------------------------
  it("reload re-reads the YAML file from disk", async () => {
    configPath = createTempYaml(validYaml);
    registry = new ModelRegistryService(configPath);
    await registry.load();
    expect(registry.isLoaded()).toBe(true);

    // Add a new model to the file and reload
    const updatedYaml = validYaml.replace(
      /models:\n\s+- name: gpt-4/,
      `models:
        - name: new-model
          provider: openai
          enabled: true
          rateLimit: 10
        - name: gpt-4`,
    );
    writeFileSync(configPath, updatedYaml, "utf-8");

    await registry.reload();
    const model = registry.getModel("new-model", "dev");
    expect(model).not.toBeNull();
    expect(model!.name).toBe("new-model");
  });
});
