import { describe, it, expect } from "vitest";
import { validateDnsName, getDnsNameError } from "./validate-name.js";

describe("validateDnsName", () => {
  it("should accept simple lowercase names", () => {
    expect(validateDnsName("myapp")).toBe(true);
  });

  it("should accept names with hyphens", () => {
    expect(validateDnsName("my-app")).toBe(true);
  });

  it("should accept names with digits", () => {
    expect(validateDnsName("app2")).toBe(true);
  });

  it("should accept names with letters, digits, and hyphens", () => {
    expect(validateDnsName("my-app-v2")).toBe(true);
  });

  it("should accept single-letter names", () => {
    expect(validateDnsName("a")).toBe(true);
  });

  it("should accept names up to 63 characters", () => {
    const name = "a".repeat(63);
    expect(validateDnsName(name)).toBe(true);
  });

  it("should reject names longer than 63 characters", () => {
    const name = "a".repeat(64);
    expect(validateDnsName(name)).toBe(false);
  });

  it("should reject uppercase letters", () => {
    expect(validateDnsName("MyApp")).toBe(false);
  });

  it("should reject underscores", () => {
    expect(validateDnsName("my_app")).toBe(false);
  });

  it("should reject names starting with a digit", () => {
    expect(validateDnsName("1app")).toBe(false);
  });

  it("should reject names starting with a hyphen", () => {
    expect(validateDnsName("-app")).toBe(false);
  });

  it("should reject names ending with a hyphen", () => {
    expect(validateDnsName("app-")).toBe(false);
  });

  it("should reject empty string", () => {
    expect(validateDnsName("")).toBe(false);
  });

  it("should reject names with spaces", () => {
    expect(validateDnsName("my app")).toBe(false);
  });

  it("should reject names with special characters", () => {
    expect(validateDnsName("my@app!")).toBe(false);
  });
});

describe("getDnsNameError", () => {
  it("should return null for valid names", () => {
    expect(getDnsNameError("myapp")).toBeNull();
    expect(getDnsNameError("my-app")).toBeNull();
    expect(getDnsNameError("app2")).toBeNull();
  });

  it("should return error for empty name", () => {
    expect(getDnsNameError("")).toBe("Name is required");
  });

  it("should return error for name exceeding 63 characters", () => {
    const name = "a".repeat(64);
    expect(getDnsNameError(name)).toBe("Name must be at most 63 characters");
  });

  it("should return error when name does not start with lowercase letter", () => {
    expect(getDnsNameError("1app")).toBe("Name must start with a lowercase letter");
    expect(getDnsNameError("App")).toBe("Name must start with a lowercase letter");
  });

  it("should return error for invalid characters", () => {
    expect(getDnsNameError("my_app")).toBe(
      "Name must only contain lowercase letters, digits, and hyphens, and must not end with a hyphen",
    );
    expect(getDnsNameError("my app")).toBe(
      "Name must only contain lowercase letters, digits, and hyphens, and must not end with a hyphen",
    );
    expect(getDnsNameError("app!")).toBe(
      "Name must only contain lowercase letters, digits, and hyphens, and must not end with a hyphen",
    );
  });

  it("should return error for trailing hyphen", () => {
    expect(getDnsNameError("app-")).toBe(
      "Name must only contain lowercase letters, digits, and hyphens, and must not end with a hyphen",
    );
  });
});
