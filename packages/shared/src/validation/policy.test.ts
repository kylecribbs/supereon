import { describe, it, expect } from "vitest";
import { validateABACPolicy } from "./policy.js";

describe("validateABACPolicy", () => {
  const validPolicy = {
    id: "pol-001",
    name: "Dev deploy policy",
    description: "Controls who can deploy to dev",
    environment: ["dev"],
    rules: [
      {
        action: "deploy",
        resource: "dev/*",
        effect: "allow",
        conditions: [
          { attribute: "clearance", operator: "gte", value: "confidential" },
        ],
      },
    ],
  };

  // ── root validation ──────────────────────────────────────────────
  describe("root validation", () => {
    it("passes for a valid policy", () => {
      const result = validateABACPolicy(validPolicy);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it("rejects null root", () => {
      const result = validateABACPolicy(null);
      expect(result.valid).toBe(false);
      expect(result.errors[0]?.code).toBe("INVALID_ROOT");
    });

    it("rejects undefined root", () => {
      const result = validateABACPolicy(undefined);
      expect(result.valid).toBe(false);
      expect(result.errors[0]?.code).toBe("INVALID_ROOT");
    });

    it("rejects non-object root (string)", () => {
      const result = validateABACPolicy("hello");
      expect(result.valid).toBe(false);
      expect(result.errors[0]?.code).toBe("INVALID_ROOT");
    });

    it("rejects non-object root (number)", () => {
      const result = validateABACPolicy(42);
      expect(result.valid).toBe(false);
      expect(result.errors[0]?.code).toBe("INVALID_ROOT");
    });

    it("treats empty array root as object (typeof [] === 'object'), reports field errors", () => {
      const result = validateABACPolicy([]);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD")).toBe(true);
    });
  });

  // ── top-level fields ─────────────────────────────────────────────
  describe("top-level fields", () => {
    it("rejects missing id", () => {
      const policy = { ...validPolicy, id: undefined };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "id")).toBe(true);
    });

    it("rejects id that is not a string", () => {
      const policy = { ...validPolicy, id: 123 };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "id")).toBe(true);
    });

    it("rejects missing name", () => {
      const policy = { ...validPolicy, name: undefined };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "name")).toBe(true);
    });

    it("rejects name that is not a string", () => {
      const policy = { ...validPolicy, name: true };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "name")).toBe(true);
    });

    it("rejects missing description", () => {
      const policy = { ...validPolicy, description: undefined };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "description")).toBe(true);
    });

    it("rejects description that is not a string", () => {
      const policy = { ...validPolicy, description: ["desc"] };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "description")).toBe(true);
    });
  });

  // ── environment ──────────────────────────────────────────────────
  describe("environment", () => {
    it("rejects environment that is not an array", () => {
      const policy = { ...validPolicy, environment: "dev" };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_TYPE" && e.path === "environment")).toBe(true);
    });

    it("rejects environment with invalid value", () => {
      const policy = { ...validPolicy, environment: ["invalid-env"] };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_ENVIRONMENT")).toBe(true);
    });

    it("reports errors for every invalid environment in the array", () => {
      const policy = { ...validPolicy, environment: ["dev", "invalid1", "invalid2"] };
      const result = validateABACPolicy(policy);
      expect(result.errors.filter((e) => e.code === "INVALID_ENVIRONMENT")).toHaveLength(2);
    });

    it("accepts missing environment (optional field)", () => {
      const policy = { ...validPolicy };
      delete (policy as Record<string, unknown>).environment;
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(true);
    });

    it("accepts all valid environments", () => {
      const policy = { ...validPolicy, environment: ["dev", "staging", "production"] };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(true);
    });
  });

  // ── rules array ──────────────────────────────────────────────────
  describe("rules array", () => {
    it("rejects missing rules", () => {
      const policy = { ...validPolicy, rules: undefined };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "rules")).toBe(true);
    });

    it("rejects rules that is not an array", () => {
      const policy = { ...validPolicy, rules: "not-array" };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "rules")).toBe(true);
    });

    it("warns on empty rules array", () => {
      const policy = { ...validPolicy, rules: [] };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(true);
      expect(result.warnings.some((w) => w.code === "EMPTY_RULES")).toBe(true);
    });

    it("rejects null rule entry", () => {
      const policy = { ...validPolicy, rules: [null] };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_TYPE")).toBe(true);
    });

    it("rejects non-object rule entry", () => {
      const policy = { ...validPolicy, rules: ["string-rule" as unknown as object] };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_TYPE")).toBe(true);
    });
  });

  // ── rule fields ──────────────────────────────────────────────────
  describe("rule fields", () => {
    it("rejects rule without action", () => {
      const policy = {
        ...validPolicy,
        rules: [
          { resource: "dev/*", effect: "allow", conditions: [{ attribute: "clearance", operator: "gte", value: "confidential" }] },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "rules[0].action")).toBe(true);
    });

    it("rejects rule with non-string action", () => {
      const policy = {
        ...validPolicy,
        rules: [
          { action: true, resource: "dev/*", effect: "allow", conditions: [] },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "rules[0].action")).toBe(true);
    });

    it("rejects rule without resource", () => {
      const policy = {
        ...validPolicy,
        rules: [
          { action: "deploy", effect: "allow", conditions: [{ attribute: "clearance", operator: "gte", value: "confidential" }] },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "rules[0].resource")).toBe(true);
    });

    it("rejects rule with non-string resource", () => {
      const policy = {
        ...validPolicy,
        rules: [
          { action: "deploy", resource: 123, effect: "allow", conditions: [] },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "rules[0].resource")).toBe(true);
    });

    it("rejects rule without effect", () => {
      const policy = {
        ...validPolicy,
        rules: [
          { action: "deploy", resource: "dev/*", conditions: [{ attribute: "clearance", operator: "gte", value: "confidential" }] },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "rules[0].effect")).toBe(true);
    });

    it("rejects rule with non-string effect", () => {
      const policy = {
        ...validPolicy,
        rules: [
          { action: "deploy", resource: "dev/*", effect: true, conditions: [] },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "rules[0].effect")).toBe(true);
    });

    it("rejects invalid effect", () => {
      const policy = {
        ...validPolicy,
        rules: [{ action: "deploy", resource: "dev/*", effect: "grant", conditions: [] }],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_EFFECT")).toBe(true);
    });

    it("accepts allow effect", () => {
      const policy = {
        ...validPolicy,
        rules: [{ action: "deploy", resource: "dev/*", effect: "allow", conditions: [] }],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(true);
    });

    it("accepts deny effect", () => {
      const policy = {
        ...validPolicy,
        rules: [{ action: "deploy", resource: "dev/*", effect: "deny", conditions: [] }],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(true);
    });
  });

  // ── rule.conditions ──────────────────────────────────────────────
  describe("rule.conditions", () => {
    it("rejects rule without conditions", () => {
      const policy = {
        ...validPolicy,
        rules: [
          { action: "deploy", resource: "dev/*", effect: "allow" },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "rules[0].conditions")).toBe(true);
    });

    it("rejects conditions that is not an array", () => {
      const policy = {
        ...validPolicy,
        rules: [
          { action: "deploy", resource: "dev/*", effect: "allow", conditions: "not-array" },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "rules[0].conditions")).toBe(true);
    });

    it("stops validating rule after missing conditions (continue)", () => {
      const policy = {
        ...validPolicy,
        rules: [
          { action: "deploy", resource: "dev/*", effect: "allow" },
          { action: "delete", resource: "dev/*", effect: "deny", conditions: [] },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      // Only the first rule's conditions error
      expect(result.errors.filter((e) => e.path.startsWith("rules[0]"))).toHaveLength(1);
    });
  });

  // ── condition fields ─────────────────────────────────────────────
  describe("condition fields", () => {
    it("rejects condition without attribute", () => {
      const policy = {
        ...validPolicy,
        rules: [
          {
            action: "deploy",
            resource: "dev/*",
            effect: "allow",
            conditions: [{ operator: "gte", value: "confidential" }],
          },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "rules[0].conditions[0].attribute")).toBe(true);
    });

    it("rejects condition with non-string attribute", () => {
      const policy = {
        ...validPolicy,
        rules: [
          {
            action: "deploy",
            resource: "dev/*",
            effect: "allow",
            conditions: [{ attribute: 123, operator: "gte", value: "confidential" }],
          },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "rules[0].conditions[0].attribute")).toBe(true);
    });

    it("rejects condition without operator", () => {
      const policy = {
        ...validPolicy,
        rules: [
          {
            action: "deploy",
            resource: "dev/*",
            effect: "allow",
            conditions: [{ attribute: "clearance", value: "confidential" }],
          },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "rules[0].conditions[0].operator")).toBe(true);
    });

    it("rejects condition with non-string operator", () => {
      const policy = {
        ...validPolicy,
        rules: [
          {
            action: "deploy",
            resource: "dev/*",
            effect: "allow",
            conditions: [{ attribute: "clearance", operator: true, value: "confidential" }],
          },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "rules[0].conditions[0].operator")).toBe(true);
    });

    it("rejects invalid condition operator", () => {
      const policy = {
        ...validPolicy,
        rules: [
          {
            action: "deploy",
            resource: "dev/*",
            effect: "allow",
            conditions: [{ attribute: "clearance", operator: "regex", value: "admin" }],
          },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_OPERATOR")).toBe(true);
    });

    it("accepts all valid operators", () => {
      for (const op of ["eq", "ne", "in", "gte", "lte", "contains"]) {
        const policy = {
          ...validPolicy,
          rules: [
            {
              action: "deploy",
              resource: "dev/*",
              effect: "allow",
              conditions: [{ attribute: "clearance", operator: op, value: "confidential" }],
            },
          ],
        };
        const result = validateABACPolicy(policy);
        expect(result.valid).toBe(true);
      }
    });

    it("rejects condition without value", () => {
      const policy = {
        ...validPolicy,
        rules: [
          {
            action: "deploy",
            resource: "dev/*",
            effect: "allow",
            conditions: [{ attribute: "clearance", operator: "eq", value: undefined }],
          },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "rules[0].conditions[0].value")).toBe(true);
    });

    it("rejects condition with null value", () => {
      const policy = {
        ...validPolicy,
        rules: [
          {
            action: "deploy",
            resource: "dev/*",
            effect: "allow",
            conditions: [{ attribute: "clearance", operator: "eq", value: null }],
          },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "MISSING_FIELD" && e.path === "rules[0].conditions[0].value")).toBe(true);
    });

    it("rejects non-object condition entry", () => {
      const policy = {
        ...validPolicy,
        rules: [
          {
            action: "deploy",
            resource: "dev/*",
            effect: "allow",
            conditions: ["not-a-condition" as unknown as object],
          },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_TYPE")).toBe(true);
    });

    it("rejects null condition entry", () => {
      const policy = {
        ...validPolicy,
        rules: [
          {
            action: "deploy",
            resource: "dev/*",
            effect: "allow",
            conditions: [null],
          },
        ],
      };
      const result = validateABACPolicy(policy);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.code === "INVALID_TYPE")).toBe(true);
    });
  });

  // ── fully valid policy ───────────────────────────────────────────
  it("passes for a fully valid policy with all edge-case values", () => {
    const policy = {
      id: "prod-clearance",
      name: "Production Clearance Gate",
      description: "Requires clearance for production access",
      environment: ["production"],
      rules: [
        {
          action: "deploy",
          resource: "production/*",
          effect: "deny",
          conditions: [
            { attribute: "clearance", operator: "lte", value: "internal" },
          ],
        },
      ],
    };
    const result = validateABACPolicy(policy);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
  });
});
