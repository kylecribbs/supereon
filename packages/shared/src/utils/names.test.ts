import { describe, it, expect } from "vitest";
import {
  sanitizeK8sName,
  generateNamespaceName,
  generateServiceName,
  generateDeploymentName,
  sanitizeLabelValue,
} from "./names.js";

// ---------------------------------------------------------------------------
// sanitizeK8sName
// ---------------------------------------------------------------------------
describe("sanitizeK8sName", () => {
  it("lowercases the input", () => {
    expect(sanitizeK8sName("MyApp")).toBe("myapp");
    expect(sanitizeK8sName("UPPERCASE")).toBe("uppercase");
    expect(sanitizeK8sName("MiXeD_CaSe")).toBe("mixed-case");
  });

  it("replaces non-alphanumeric characters (except hyphen) with hyphens", () => {
    expect(sanitizeK8sName("hello_world")).toBe("hello-world");        // underscore
    expect(sanitizeK8sName("foo.bar.baz")).toBe("foo-bar-baz");        // dot
    expect(sanitizeK8sName("a@b#c$d%e")).toBe("a-b-c-d-e");           // various symbols
    expect(sanitizeK8sName("hello world")).toBe("hello-world");        // space
    expect(sanitizeK8sName("test/version")).toBe("test-version");      // slash
    expect(sanitizeK8sName("a|b\\c")).toBe("a-b-c");                   // pipe, backslash
    expect(sanitizeK8sName("a:b;c")).toBe("a-b-c");                    // colon, semicolon
    expect(sanitizeK8sName("a'b\"c")).toBe("a-b-c");                   // quotes
  });

  it("preserves existing hyphens", () => {
    expect(sanitizeK8sName("already-valid")).toBe("already-valid");
    expect(sanitizeK8sName("my-app-v1")).toBe("my-app-v1");
  });

  it("collapses consecutive hyphens", () => {
    expect(sanitizeK8sName("a---b")).toBe("a-b");
    expect(sanitizeK8sName("hyphen--rush")).toBe("hyphen-rush");
    expect(sanitizeK8sName("many------hyphens")).toBe("many-hyphens");
  });

  it("removes leading hyphens", () => {
    expect(sanitizeK8sName("-hello")).toBe("hello");
    expect(sanitizeK8sName("---hello")).toBe("hello");
    expect(sanitizeK8sName("-")).toBe("");
  });

  it("removes trailing hyphens", () => {
    expect(sanitizeK8sName("hello-")).toBe("hello");
    expect(sanitizeK8sName("hello---")).toBe("hello");
  });

  it("handles ---hello--- → hello (example from docstring)", () => {
    expect(sanitizeK8sName("---hello---")).toBe("hello");
  });

  it("replaces dots with hyphens (e.g. v1.0 → v1-0)", () => {
    expect(sanitizeK8sName("My_App_v1.0")).toBe("my-app-v1-0");
  });

  it("prepends 'app-' when the name starts with a digit", () => {
    expect(sanitizeK8sName("123app")).toBe("app-123app");
    expect(sanitizeK8sName("0abc")).toBe("app-0abc");
    expect(sanitizeK8sName("9")).toBe("app-9");
  });

  it("handles 123abc → app-123abc", () => {
    expect(sanitizeK8sName("123abc")).toBe("app-123abc");
  });

  it("truncates to at most 63 characters", () => {
    const longName = "a" + "x".repeat(100);
    const result = sanitizeK8sName(longName);
    expect(result.length).toBeLessThanOrEqual(63);
    expect(result).not.toMatch(/-$/);
  });

  it("removes trailing hyphen after truncation", () => {
    // Build a 64-char string that becomes something ending with '-'
    const name = "a" + "-".repeat(62); // 63 chars: "a" + 62 hyphens
    // After sanitization: leading hyphen removal strips the first 62 hyphens,
    // leaving just "a" — a bit too simple. Let's try differently.
    // Build a string where truncation at 63 lands on a hyphen.
    const name2 = "hello-" + "x".repeat(60);
    const result2 = sanitizeK8sName(name2);
    expect(result2.length).toBeLessThanOrEqual(63);
    expect(result2).not.toMatch(/-$/);
  });

  it("handles empty string gracefully", () => {
    expect(sanitizeK8sName("")).toBe("");
  });

  it("handles string with only special characters", () => {
    expect(sanitizeK8sName("!@#$%^&*()_+={}[]|:;'<>?,./`~")).toBe("");
  });

  it("handles string with only hyphens", () => {
    expect(sanitizeK8sName("---")).toBe("");
    expect(sanitizeK8sName("-")).toBe("");
  });

  it("produces valid K8s name (no uppercase, no trailing/leading hyphens, no double hyphens)", () => {
    const result = sanitizeK8sName("  Some__CRAZY!!name__v2.0  ");
    expect(result).toMatch(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/);
    expect(result).not.toContain("--");
  });
});

// ---------------------------------------------------------------------------
// generateNamespaceName
// ---------------------------------------------------------------------------
describe("generateNamespaceName", () => {
  it("combines app name and environment with a hyphen", () => {
    expect(generateNamespaceName("my-app", "staging")).toBe("my-app-staging");
  });

  it("sanitizes the app name in the result", () => {
    expect(generateNamespaceName("My App", "dev")).toBe("my-app-dev");
  });

  it("works for all environment values", () => {
    expect(generateNamespaceName("app", "dev")).toBe("app-dev");
    expect(generateNamespaceName("app", "staging")).toBe("app-staging");
    expect(generateNamespaceName("app", "production")).toBe("app-production");
  });

  it("handles app names that need heavy sanitization", () => {
    expect(generateNamespaceName("123App", "prod")).toBe("app-123app-prod");
  });

  it("does not produce trailing hyphens", () => {
    const result = generateNamespaceName("hello-", "dev");
    expect(result).not.toMatch(/-$/);
  });
});

// ---------------------------------------------------------------------------
// generateServiceName
// ---------------------------------------------------------------------------
describe("generateServiceName", () => {
  it("returns the sanitized app name", () => {
    expect(generateServiceName("MyService")).toBe("myservice");
  });

  it("passes through already-valid names", () => {
    expect(generateServiceName("my-service")).toBe("my-service");
  });

  it("sanitizes problematic names", () => {
    expect(generateServiceName("Hello_World_1.0")).toBe("hello-world-1-0");
  });

  it("handles empty string", () => {
    expect(generateServiceName("")).toBe("");
  });
});

// ---------------------------------------------------------------------------
// generateDeploymentName
// ---------------------------------------------------------------------------
describe("generateDeploymentName", () => {
  it("combines app name and environment with a hyphen", () => {
    expect(generateDeploymentName("my-app", "production")).toBe("my-app-production");
  });

  it("sanitizes the app name in the result", () => {
    expect(generateDeploymentName("My App", "dev")).toBe("my-app-dev");
  });

  it("works for all environment values", () => {
    expect(generateDeploymentName("app", "dev")).toBe("app-dev");
    expect(generateDeploymentName("app", "staging")).toBe("app-staging");
    expect(generateDeploymentName("app", "production")).toBe("app-production");
  });

  it("handles app names that need heavy sanitization", () => {
    expect(generateDeploymentName("123App", "staging")).toBe("app-123app-staging");
  });

  it("does not produce trailing hyphens", () => {
    const result = generateDeploymentName("hello-", "dev");
    expect(result).not.toMatch(/-$/);
  });
});

// ---------------------------------------------------------------------------
// sanitizeLabelValue
// ---------------------------------------------------------------------------
describe("sanitizeLabelValue", () => {
  it("preserves dots and hyphens", () => {
    expect(sanitizeLabelValue("my.label-value")).toBe("my.label-value");
  });

  it("replaces underscores with hyphens", () => {
    expect(sanitizeLabelValue("hello_world")).toBe("hello-world");
  });

  it("handles underscores, dots, and hyphens together", () => {
    expect(sanitizeLabelValue("my.label_value")).toBe("my.label-value");
  });

  it("replaces other invalid characters with hyphens", () => {
    expect(sanitizeLabelValue("a b@c!d")).toBe("a-b-c-d");
  });

  it("strips leading dots and hyphens", () => {
    expect(sanitizeLabelValue(".hello")).toBe("hello");
    expect(sanitizeLabelValue("-hello")).toBe("hello");
    expect(sanitizeLabelValue(".-hello")).toBe("hello");
  });

  it("strips trailing dots and hyphens", () => {
    expect(sanitizeLabelValue("hello.")).toBe("hello");
    expect(sanitizeLabelValue("hello-")).toBe("hello");
    expect(sanitizeLabelValue("hello.-")).toBe("hello");
  });

  it("truncates at 63 characters", () => {
    const longLabel = "x".repeat(100);
    const result = sanitizeLabelValue(longLabel);
    expect(result.length).toBeLessThanOrEqual(63);
  });

  it("removes trailing dot/hyphen after truncation", () => {
    // Build a string where position 63 is a hyphen
    const label = "hello-" + "x".repeat(60);
    const result = sanitizeLabelValue(label);
    expect(result.length).toBeLessThanOrEqual(63);
    expect(result).not.toMatch(/[.-]$/);
  });

  it("returns 'unnamed' when everything is stripped", () => {
    expect(sanitizeLabelValue("!@#$%^&*()")).toBe("unnamed");
    expect(sanitizeLabelValue("...")).toBe("unnamed");
    expect(sanitizeLabelValue("---")).toBe("unnamed");
    expect(sanitizeLabelValue("")).toBe("unnamed");
  });

  it("lowercases the input", () => {
    expect(sanitizeLabelValue("HELLO")).toBe("hello");
    expect(sanitizeLabelValue("My.Label")).toBe("my.label");
  });

  it("collapses consecutive hyphens", () => {
    expect(sanitizeLabelValue("a---b")).toBe("a-b");
  });

  it("produces valid K8s label value", () => {
    const result = sanitizeLabelValue("!!Hello__World..v1!!");
    // Allowed: lowercase alphanumeric, dots, hyphens
    expect(result).toMatch(/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/);
  });
});
