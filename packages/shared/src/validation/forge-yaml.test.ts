import { describe, it, expect } from "vitest";
import { validateForgeConfig, validateDependencies } from "./forge-yaml.js";

describe("validateForgeConfig", () => {
  // ── root validation ──────────────────────────────────────────────
  describe("root validation", () => {
    it("passes for a valid minimal config", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "my-app", version: "1.0.0" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          dependencies: [],
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it("rejects null root", () => {
      const result = validateForgeConfig(null);
      expect(result.valid).toBe(false);
      expect(result.errors[0]?.code).toBe("INVALID_ROOT");
      expect(result.errors[0]?.path).toBe("$");
    });

    it("rejects undefined root", () => {
      const result = validateForgeConfig(undefined);
      expect(result.valid).toBe(false);
      expect(result.errors[0]?.code).toBe("INVALID_ROOT");
    });

    it("rejects non-object root (string)", () => {
      const result = validateForgeConfig("hello");
      expect(result.valid).toBe(false);
      expect(result.errors[0]?.code).toBe("INVALID_ROOT");
    });

    it("rejects non-object root (number)", () => {
      const result = validateForgeConfig(42);
      expect(result.valid).toBe(false);
      expect(result.errors[0]?.code).toBe("INVALID_ROOT");
    });

    it("treats empty array root as object (typeof [] === 'object'), reports field errors", () => {
      // An empty array passes `typeof !== "object"` check so it proceeds to field validation
      const result = validateForgeConfig([]);
      expect(result.valid).toBe(false);
      // Since array has no apiVersion/kind/metadata/spec, the first error is MISSING_FIELD
      expect(result.errors.some((e) => e.code === "MISSING_FIELD")).toBe(true);
    });
  });

  // ── apiVersion ───────────────────────────────────────────────────
  describe("apiVersion", () => {
    it("rejects missing apiVersion", () => {
      const config = {
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "apiVersion")).toBe(true);
    });

    it("rejects unsupported apiVersion", () => {
      const config = {
        apiVersion: "v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_API_VERSION")).toBe(true);
    });
  });

  // ── kind ─────────────────────────────────────────────────────────
  describe("kind", () => {
    it("rejects missing kind", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "kind")).toBe(true);
    });

    it("rejects wrong kind", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "Service",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_KIND")).toBe(true);
    });
  });

  // ── metadata ─────────────────────────────────────────────────────
  describe("metadata", () => {
    it("rejects missing metadata", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "metadata")).toBe(true);
    });

    it("rejects metadata as string (non-object)", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: "bogus",
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "metadata")).toBe(true);
    });

    it("rejects metadata.name longer than 63 chars", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a".repeat(100), version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_NAME_LENGTH")).toBe(true);
    });

    it("rejects metadata.name with invalid characters (uppercase)", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "My-App", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_NAME_FORMAT")).toBe(true);
    });

    it("rejects metadata.name starting with a hyphen", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "-my-app", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_NAME_FORMAT")).toBe(true);
    });

    it("rejects metadata.name ending with a hyphen", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "my-app-", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_NAME_FORMAT")).toBe(true);
    });

    it("rejects metadata.name that is a non-string", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: 123, version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "metadata.name")).toBe(true);
    });

    it("rejects missing metadata.version", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "my-app" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "metadata.version")).toBe(true);
    });

    it("rejects metadata.version that is not a string", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "my-app", version: 2 },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "metadata.version")).toBe(true);
    });

    it("accepts DNS-safe name with hyphens", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "my-app-v2", version: "1.0.0" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(true);
    });

    it("accepts single-character name", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(true);
    });
  });

  // ── spec ─────────────────────────────────────────────────────────
  describe("spec", () => {
    it("rejects missing spec", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "my-app", version: "1" },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec")).toBe(true);
    });

    it("rejects spec as non-object", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "my-app", version: "1" },
        spec: "invalid",
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec")).toBe(true);
    });

    it("reports no further errors once spec is missing (early return)", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "my-app", version: "1" },
      };
      const result = validateForgeConfig(config);
      // Only spec MISSING_FIELD error, no cascade
      expect(result.errors.filter((e) => e.path.startsWith("spec."))).toHaveLength(0);
    });
  });

  // ── spec.language ────────────────────────────────────────────────
  describe("spec.language", () => {
    it("rejects missing language", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec.language")).toBe(true);
    });

    it("rejects language that is not a string", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: true,
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec.language")).toBe(true);
    });

    it("rejects invalid language", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "my-app", version: "1" },
        spec: {
          language: "rust",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_LANGUAGE")).toBe(true);
    });

    it("accepts all valid languages: nodejs, python, go", () => {
      for (const lang of ["nodejs", "python", "go"]) {
        const config = {
          apiVersion: "forge.sh/v1",
          kind: "App",
          metadata: { name: `app-${lang}`, version: "1" },
          spec: {
            language: lang,
            framework: "express",
            impact: "low",
            environment: "dev",
            resources: { cpu: "1", memory: "2Gi" },
          },
        };
        expect(validateForgeConfig(config).valid).toBe(true);
      }
    });
  });

  // ── spec.framework ───────────────────────────────────────────────
  describe("spec.framework", () => {
    it("rejects missing framework", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec.framework")).toBe(true);
    });

    it("rejects invalid framework", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "my-app", version: "1" },
        spec: {
          language: "nodejs",
          framework: "django",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_FRAMEWORK")).toBe(true);
    });

    it("accepts all valid frameworks", () => {
      for (const fw of ["fastapi", "express", "fastify", "gin", "generic"]) {
        const config = {
          apiVersion: "forge.sh/v1",
          kind: "App",
          metadata: { name: `app-${fw}`, version: "1" },
          spec: {
            language: "nodejs",
            framework: fw,
            impact: "low",
            environment: "dev",
            resources: { cpu: "1", memory: "2Gi" },
          },
        };
        expect(validateForgeConfig(config).valid).toBe(true);
      }
    });
  });

  // ── spec.impact ──────────────────────────────────────────────────
  describe("spec.impact", () => {
    it("rejects missing impact", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec.impact")).toBe(true);
    });

    it("rejects invalid impact", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "critical",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_IMPACT")).toBe(true);
    });

    it("accepts all valid impact levels: low, moderate, high", () => {
      for (const impact of ["low", "moderate", "high"]) {
        const config = {
          apiVersion: "forge.sh/v1",
          kind: "App",
          metadata: { name: `app-${impact}`, version: "1" },
          spec: {
            language: "nodejs",
            framework: "express",
            impact,
            environment: "dev",
            resources: { cpu: "1", memory: "2Gi" },
          },
        };
        expect(validateForgeConfig(config).valid).toBe(true);
      }
    });
  });

  // ── spec.environment ─────────────────────────────────────────────
  describe("spec.environment", () => {
    it("rejects missing environment", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec.environment")).toBe(true);
    });

    it("rejects environment that is not a string", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: ["dev"],
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec.environment")).toBe(true);
    });

    it("rejects invalid environment", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "my-app", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "prod",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_ENVIRONMENT")).toBe(true);
    });

    it("accepts all valid environments: dev, staging, production", () => {
      for (const env of ["dev", "staging", "production"]) {
        const config = {
          apiVersion: "forge.sh/v1",
          kind: "App",
          metadata: { name: `app-${env}`, version: "1" },
          spec: {
            language: "nodejs",
            framework: "express",
            impact: "low",
            environment: env,
            resources: { cpu: "1", memory: "2Gi" },
          },
        };
        expect(validateForgeConfig(config).valid).toBe(true);
      }
    });
  });

  // ── spec.dependencies ────────────────────────────────────────────
  describe("spec.dependencies", () => {
    it("rejects dependencies that is not an array", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          dependencies: "not-array",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_TYPE" && e.path === "spec.dependencies")).toBe(true);
    });

    it("forwards warnings from validateDependencies (unapproved dep)", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "my-app", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          dependencies: [{ name: "bad-dep", approved: false }],
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(true);
      expect(result.warnings.some((w) => w.code === "UNAPPROVED_DEPENDENCY")).toBe(true);
    });

    it("accepts missing dependencies (optional field)", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(true);
    });
  });

  // ── spec.resources ───────────────────────────────────────────────
  describe("spec.resources", () => {
    it("rejects missing resources", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec.resources")).toBe(true);
    });

    it("rejects resources as non-object", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: "string",
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec.resources")).toBe(true);
    });

    it("rejects missing spec.resources.cpu", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { memory: "4Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec.resources.cpu")).toBe(true);
    });

    it("rejects non-string spec.resources.cpu", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: 2, memory: "4Gi" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec.resources.cpu")).toBe(true);
    });

    it("rejects missing spec.resources.memory", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "2" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec.resources.memory")).toBe(true);
    });

    it("rejects non-string spec.resources.memory", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "2", memory: 4096 },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec.resources.memory")).toBe(true);
    });
  });

  // ── spec.networking ──────────────────────────────────────────────
  describe("spec.networking", () => {
    it("rejects networking as non-object", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
          networking: "not-object",
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_TYPE" && e.path === "spec.networking")).toBe(true);
    });

    it("rejects spec.networking.ingress that is not a boolean", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
          networking: { ingress: "yes" },
        },
      };
      const result = validateForgeConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_TYPE" && e.path === "spec.networking.ingress")).toBe(true);
    });

    it("accepts networking.ingress as boolean true", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
          networking: { ingress: true },
        },
      };
      expect(validateForgeConfig(config).valid).toBe(true);
    });

    it("accepts networking as an empty object", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
          networking: {},
        },
      };
      expect(validateForgeConfig(config).valid).toBe(true);
    });

    it("accepts missing networking (optional field)", () => {
      const config = {
        apiVersion: "forge.sh/v1",
        kind: "App",
        metadata: { name: "a", version: "1" },
        spec: {
          language: "nodejs",
          framework: "express",
          impact: "low",
          environment: "dev",
          resources: { cpu: "1", memory: "2Gi" },
        },
      };
      expect(validateForgeConfig(config).valid).toBe(true);
    });
  });

  // ── fully valid config ───────────────────────────────────────────
  it("passes for a fully valid config covering all fields", () => {
    const config = {
      apiVersion: "forge.sh/v1",
      kind: "App",
      metadata: { name: "my-app", version: "1.0.0" },
      spec: {
        language: "python",
        framework: "fastapi",
        impact: "moderate",
        environment: "production",
        dependencies: [{ name: "pydantic", version: "2.0", approved: true }],
        resources: { cpu: "4", memory: "8Gi" },
        networking: { ingress: true },
      },
    };
    const result = validateForgeConfig(config);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
  });
});

describe("validateDependencies", () => {
  it("passes for an empty list", () => {
    const result = validateDependencies([]);
    expect(result.valid).toBe(true);
  });

  it("passes for valid dependencies", () => {
    const result = validateDependencies([{ name: "express", version: "4.18.0", approved: true }]);
    expect(result.valid).toBe(true);
  });

  it("warns on unapproved dependencies", () => {
    const result = validateDependencies([{ name: "express", version: "4.18.0", approved: false }]);
    expect(result.valid).toBe(true);
    expect(result.warnings.some((w) => w.code === "UNAPPROVED_DEPENDENCY")).toBe(true);
  });

  it("rejects non-array input", () => {
    const result = validateDependencies("not-array" as unknown as unknown[]);
    expect(result.valid).toBe(false);
    expect(result.errors[0]?.code).toBe("INVALID_TYPE");
  });

  it("rejects null entries", () => {
    const result = validateDependencies([null as unknown as unknown]);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "INVALID_TYPE")).toBe(true);
  });

  it("rejects undefined entries", () => {
    const result = validateDependencies([undefined as unknown as unknown]);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "INVALID_TYPE")).toBe(true);
  });

  it("rejects non-object entries (string)", () => {
    const result = validateDependencies(["hello" as unknown as unknown]);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "INVALID_TYPE")).toBe(true);
  });

  it("rejects entry with missing name", () => {
    const result = validateDependencies([{ version: "1.0.0" } as unknown as unknown]);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "spec.dependencies[0].name")).toBe(true);
  });

  it("rejects entry with non-string name", () => {
    const result = validateDependencies([{ name: 123 } as unknown as unknown]);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "MISSING_FIELD")).toBe(true);
  });

  it("handles multiple entries mixing valid and invalid", () => {
    const result = validateDependencies([
      { name: "good", version: "1.0", approved: true },
      null as unknown as unknown,
      { name: "bad-dep", approved: false },
    ]);
    // Has both an error (null entry) and a warning (unapproved)
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "INVALID_TYPE")).toBe(true);
    expect(result.warnings.some((w) => w.code === "UNAPPROVED_DEPENDENCY")).toBe(true);
    // Still reports the warning despite errors
    expect(result.warnings.length).toBeGreaterThanOrEqual(1);
  });
});
