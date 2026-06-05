import { describe, it, expect } from "vitest";
import { validateModelRegistry } from "./model-registry.js";

describe("validateModelRegistry", () => {
  const validRegistry = {
    apiVersion: "forge.sh/v1",
    kind: "ModelRegistry",
    spec: {
      environments: {
        dev: {
          models: [
            { name: "gpt-4", provider: "openai", enabled: true },
          ],
        },
      },
    },
  };

  // ── root validation ──────────────────────────────────────────────
  describe("root validation", () => {
    it("passes for a valid minimal registry", () => {
      const result = validateModelRegistry(validRegistry);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it("rejects null root", () => {
      const result = validateModelRegistry(null);
      expect(result.valid).toBe(false);
      expect(result.errors[0]?.code).toBe("INVALID_ROOT");
    });

    it("rejects undefined root", () => {
      const result = validateModelRegistry(undefined);
      expect(result.valid).toBe(false);
      expect(result.errors[0]?.code).toBe("INVALID_ROOT");
    });

    it("rejects non-object root (string)", () => {
      const result = validateModelRegistry("hello");
      expect(result.valid).toBe(false);
      expect(result.errors[0]?.code).toBe("INVALID_ROOT");
    });

    it("rejects non-object root (number)", () => {
      const result = validateModelRegistry(42);
      expect(result.valid).toBe(false);
      expect(result.errors[0]?.code).toBe("INVALID_ROOT");
    });

    it("treats empty array root as object (typeof [] === 'object'), reports field errors", () => {
      const result = validateModelRegistry([]);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD")).toBe(true);
    });
  });

  // ── apiVersion ───────────────────────────────────────────────────
  describe("apiVersion", () => {
    it("rejects missing apiVersion", () => {
      const reg = {
        kind: "ModelRegistry",
        spec: { environments: { dev: { models: [] } } },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "apiVersion")).toBe(true);
    });

    it("rejects wrong apiVersion", () => {
      const reg = {
        apiVersion: "v1",
        kind: "ModelRegistry",
        spec: { environments: { dev: { models: [] } } },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_API_VERSION")).toBe(true);
    });
  });

  // ── kind ─────────────────────────────────────────────────────────
  describe("kind", () => {
    it("rejects missing kind", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        spec: { environments: { dev: { models: [] } } },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "kind")).toBe(true);
    });

    it("rejects wrong kind", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        spec: { environments: { dev: { models: [] } } },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_KIND")).toBe(true);
    });
  });

  // ── spec ─────────────────────────────────────────────────────────
  describe("spec", () => {
    it("rejects missing spec", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec")).toBe(true);
    });

    it("rejects spec as non-object", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: "invalid",
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec")).toBe(true);
    });

    it("stops at missing spec (early return)", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
      };
      const result = validateModelRegistry(reg);
      // Only top-level errors, no spec.environments cascading
      expect(result.errors.length).toBe(1);
    });
  });

  // ── spec.environments ────────────────────────────────────────────
  describe("spec.environments", () => {
    it("rejects missing spec.environments", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {},
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec.environments")).toBe(true);
    });

    it("rejects spec.environments as non-object", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: { environments: "string" },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec.environments")).toBe(true);
    });

    it("rejects invalid environment key", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            prod: { models: [{ name: "gpt-4", provider: "openai", enabled: true }] },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_ENVIRONMENT")).toBe(true);
    });

    it("rejects environment value that is not an object", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: "not-an-object",
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_TYPE" && e.path === "spec.environments.dev")).toBe(true);
    });

    it("rejects environment without models array", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: {},
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec.environments.dev.models")).toBe(true);
    });

    it("rejects environment with models not an array", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: { models: "not-array" },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD")).toBe(true);
    });
  });

  // ── model fields ─────────────────────────────────────────────────
  describe("model fields", () => {
    it("rejects missing model name", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: { models: [{ provider: "openai", enabled: true }] },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path.includes("name"))).toBe(true);
    });

    it("rejects model name that is not a string", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: { models: [{ name: 123, provider: "openai" }] },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path.includes("name"))).toBe(true);
    });

    it("rejects missing model provider", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: { models: [{ name: "my-model", enabled: true }] },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path.includes("provider"))).toBe(true);
    });

    it("rejects model provider that is not a string", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: { models: [{ name: "my-model", provider: true, enabled: true }] },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path.includes("provider"))).toBe(true);
    });

    it("warns on unknown provider", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: { models: [{ name: "my-model", provider: "unknown-provider", enabled: true }] },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(true);
      expect(result.warnings.some((w) => w.code === "UNKNOWN_PROVIDER")).toBe(true);
    });

    it("accepts all known providers without warning", () => {
      for (const provider of ["openai", "anthropic", "aws_bedrock", "ollama", "azure_openai"]) {
        const reg = {
          apiVersion: "forge.sh/v1",
          kind: "ModelRegistry",
          spec: {
            environments: {
              dev: { models: [{ name: `model-${provider}`, provider, enabled: true }] },
            },
          },
        };
        const result = validateModelRegistry(reg);
        expect(result.valid).toBe(true);
        expect(result.warnings.some((w) => w.code === "UNKNOWN_PROVIDER")).toBe(false);
      }
    });

    it("rejects model.enabled that is not a boolean", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: {
              models: [
                { name: "gpt-4", provider: "openai", enabled: "yes" as unknown as boolean },
              ],
            },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_TYPE" && e.path.includes("enabled"))).toBe(true);
    });

    it("accepts model without enabled flag (defaults to undefined)", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: { models: [{ name: "gpt-4", provider: "openai" }] },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(true);
    });

    it("rejects rateLimit of zero", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: { models: [{ name: "gpt-4", provider: "openai", enabled: true, rateLimit: 0 }] },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_RATE_LIMIT")).toBe(true);
    });

    it("rejects negative rateLimit", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: {
              models: [
                { name: "gpt-4", provider: "openai", enabled: true, rateLimit: -5 },
              ],
            },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_RATE_LIMIT")).toBe(true);
    });

    it("rejects rateLimit that is not a number", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: {
              models: [
                { name: "gpt-4", provider: "openai", enabled: true, rateLimit: "100" as unknown as number },
              ],
            },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_RATE_LIMIT")).toBe(true);
    });

    it("accepts positive rateLimit", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: { models: [{ name: "gpt-4", provider: "openai", enabled: true, rateLimit: 100 }] },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(true);
    });

    it("rejects negative costPerTokenInput", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: {
              models: [
                { name: "gpt-4", provider: "openai", enabled: true, costPerTokenInput: -1 },
              ],
            },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_COST" && e.path.includes("costPerTokenInput"))).toBe(true);
    });

    it("rejects negative costPerTokenOutput", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: {
              models: [
                { name: "gpt-4", provider: "openai", enabled: true, costPerTokenOutput: -0.5 },
              ],
            },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_COST" && e.path.includes("costPerTokenOutput"))).toBe(true);
    });

    it("rejects costPerTokenInput that is not a number", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: {
              models: [
                { name: "gpt-4", provider: "openai", enabled: true, costPerTokenInput: "free" as unknown as number },
              ],
            },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_COST")).toBe(true);
    });

    it("accepts zero costPerTokenInput (free tier)", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: { models: [{ name: "gpt-4", provider: "openai", enabled: true, costPerTokenInput: 0 }] },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(true);
    });

    it("accepts valid costPerTokenInput and costPerTokenOutput", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: {
              models: [
                {
                  name: "gpt-4",
                  provider: "openai",
                  enabled: true,
                  costPerTokenInput: 0.03,
                  costPerTokenOutput: 0.06,
                },
              ],
            },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(true);
    });

    it("rejects non-object model entries", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: { models: ["not-an-object" as unknown as object] },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_TYPE")).toBe(true);
    });
  });

  // ── integration: multiple environments ───────────────────────────
  describe("multiple environments", () => {
    it("validates all environments", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: { models: [{ name: "gpt-4", provider: "openai" }] },
            staging: { models: [{ name: "gpt-4", provider: "openai" }] },
            production: { models: [{ name: "gpt-4", provider: "openai" }] },
          },
        },
      };
      const result = validateModelRegistry(reg);
      expect(result.valid).toBe(true);
    });

    it("reports errors for all invalid environments", () => {
      const reg = {
        apiVersion: "forge.sh/v1",
        kind: "ModelRegistry",
        spec: {
          environments: {
            dev: { models: [] },
            prod: { models: [] },
            uat: { models: [] },
          },
        },
      };
      const result = validateModelRegistry(reg);
      // 2 invalid environment keys
      expect(result.errors.filter((e) => e.code === "INVALID_ENVIRONMENT")).toHaveLength(2);
    });
  });

  // ── fully valid registry ─────────────────────────────────────────
  it("passes for a fully valid registry with all fields", () => {
    const reg = {
      apiVersion: "forge.sh/v1",
      kind: "ModelRegistry",
      spec: {
        environments: {
          dev: {
            models: [
              { name: "gpt-4o", provider: "openai", enabled: true, rateLimit: 100 },
            ],
          },
          staging: {
            models: [
              { name: "gpt-4-turbo", provider: "azure_openai", enabled: true, rateLimit: 200, costPerTokenInput: 0.01, costPerTokenOutput: 0.03 },
            ],
          },
        },
      },
    };
    const result = validateModelRegistry(reg);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.warnings.filter((w) => w.code === "UNKNOWN_PROVIDER")).toHaveLength(0);
  });
});
