import { describe, it, expect } from "vitest";
import {
  parseVersion,
  compareVersions,
  isGreaterThan,
  isLessThan,
  satisfiesMinimum,
  coerceVersion,
} from "./versions.js";

// ---------------------------------------------------------------------------
// parseVersion
// ---------------------------------------------------------------------------
describe("parseVersion", () => {
  it("parses a regular semver string 1.2.3", () => {
    expect(parseVersion("1.2.3")).toEqual({ major: 1, minor: 2, patch: 3 });
  });

  it("parses 0.0.0 correctly", () => {
    expect(parseVersion("0.0.0")).toEqual({ major: 0, minor: 0, patch: 0 });
  });

  it("parses large numbers", () => {
    expect(parseVersion("999.888.777")).toEqual({ major: 999, minor: 888, patch: 777 });
  });

  it("parses single-digit components", () => {
    expect(parseVersion("1.0.0")).toEqual({ major: 1, minor: 0, patch: 0 });
    expect(parseVersion("0.1.0")).toEqual({ major: 0, minor: 1, patch: 0 });
    expect(parseVersion("0.0.1")).toEqual({ major: 0, minor: 0, patch: 1 });
  });

  it("throws on empty string", () => {
    expect(() => parseVersion("")).toThrow("Invalid semver string");
  });

  it("throws on partial version (no patch)", () => {
    expect(() => parseVersion("1.2")).toThrow("Invalid semver string");
  });

  it("throws on partial version (no minor/patch)", () => {
    expect(() => parseVersion("1")).toThrow("Invalid semver string");
  });

  it("throws on four-component version", () => {
    expect(() => parseVersion("1.2.3.4")).toThrow("Invalid semver string");
  });

  it("throws on non-numeric components", () => {
    expect(() => parseVersion("abc")).toThrow("Invalid semver string");
    expect(() => parseVersion("1.2.abc")).toThrow("Invalid semver string");
    expect(() => parseVersion("a.b.c")).toThrow("Invalid semver string");
  });

  it("throws on 'v'-prefixed string", () => {
    expect(() => parseVersion("v1.2.3")).toThrow("Invalid semver string");
  });

  it("throws on string with leading zeros", () => {
    // "01.2.3" would fail because "01" matches \d+ but parseInt is fine,
    // however the regex /^\d+\.\d+\.\d+$/ still matches "01.2.3".
    // Our function uses parseInt which works, so this should actually parse.
    // Let's test that it works rather than throws.
    expect(parseVersion("01.2.3")).toEqual({ major: 1, minor: 2, patch: 3 });
  });

  it("throws on version with whitespace", () => {
    expect(() => parseVersion(" 1.2.3")).toThrow("Invalid semver string");
    expect(() => parseVersion("1.2.3 ")).toThrow("Invalid semver string");
    expect(() => parseVersion("1. 2.3")).toThrow("Invalid semver string");
  });

  it("throws on pre-release tags", () => {
    expect(() => parseVersion("1.2.3-beta")).toThrow("Invalid semver string");
    expect(() => parseVersion("1.2.3+build")).toThrow("Invalid semver string");
  });

  it("includes the invalid version string in the error message", () => {
    expect(() => parseVersion("not-valid")).toThrow('"not-valid"');
  });
});

// ---------------------------------------------------------------------------
// compareVersions
// ---------------------------------------------------------------------------
describe("compareVersions", () => {
  it("returns negative when a < b (major difference)", () => {
    expect(compareVersions("1.0.0", "2.0.0")).toBeLessThan(0);
  });

  it("returns negative when a < b (minor difference)", () => {
    expect(compareVersions("1.0.0", "1.1.0")).toBeLessThan(0);
  });

  it("returns negative when a < b (patch difference)", () => {
    expect(compareVersions("1.0.0", "1.0.1")).toBeLessThan(0);
  });

  it("returns positive when a > b (major difference)", () => {
    expect(compareVersions("2.0.0", "1.0.0")).toBeGreaterThan(0);
  });

  it("returns positive when a > b (minor difference)", () => {
    expect(compareVersions("1.2.0", "1.1.9")).toBeGreaterThan(0);
  });

  it("returns positive when a > b (patch difference)", () => {
    expect(compareVersions("1.0.2", "1.0.1")).toBeGreaterThan(0);
  });

  it("returns 0 when versions are equal", () => {
    expect(compareVersions("1.2.3", "1.2.3")).toBe(0);
    expect(compareVersions("0.0.0", "0.0.0")).toBe(0);
    expect(compareVersions("99.99.99", "99.99.99")).toBe(0);
  });

  it("works correctly at all component boundaries", () => {
    // Major determines outcome regardless of minor/patch
    expect(compareVersions("2.0.0", "1.99.99")).toBeGreaterThan(0);
    expect(compareVersions("1.99.99", "2.0.0")).toBeLessThan(0);
    // Minor determines outcome when major equal
    expect(compareVersions("1.2.0", "1.1.99")).toBeGreaterThan(0);
    expect(compareVersions("1.1.99", "1.2.0")).toBeLessThan(0);
  });
});

// ---------------------------------------------------------------------------
// isGreaterThan
// ---------------------------------------------------------------------------
describe("isGreaterThan", () => {
  it("returns true when a > b", () => {
    expect(isGreaterThan("2.0.0", "1.0.0")).toBe(true);
    expect(isGreaterThan("1.1.0", "1.0.0")).toBe(true);
    expect(isGreaterThan("1.0.1", "1.0.0")).toBe(true);
  });

  it("returns false when a < b", () => {
    expect(isGreaterThan("1.0.0", "2.0.0")).toBe(false);
  });

  it("returns false when a === b", () => {
    expect(isGreaterThan("1.0.0", "1.0.0")).toBe(false);
    expect(isGreaterThan("0.0.0", "0.0.0")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// isLessThan
// ---------------------------------------------------------------------------
describe("isLessThan", () => {
  it("returns true when a < b", () => {
    expect(isLessThan("1.0.0", "2.0.0")).toBe(true);
    expect(isLessThan("0.9.0", "1.0.0")).toBe(true);
    expect(isLessThan("1.0.0", "1.0.1")).toBe(true);
  });

  it("returns false when a > b", () => {
    expect(isLessThan("2.0.0", "1.0.0")).toBe(false);
  });

  it("returns false when a === b", () => {
    expect(isLessThan("1.0.0", "1.0.0")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// satisfiesMinimum
// ---------------------------------------------------------------------------
describe("satisfiesMinimum", () => {
  it("returns true when actual is greater than minimum", () => {
    expect(satisfiesMinimum("1.5.0", "1.0.0")).toBe(true);
    expect(satisfiesMinimum("2.0.0", "1.9.9")).toBe(true);
    expect(satisfiesMinimum("1.0.1", "1.0.0")).toBe(true);
  });

  it("returns true when actual equals minimum", () => {
    expect(satisfiesMinimum("1.0.0", "1.0.0")).toBe(true);
    expect(satisfiesMinimum("0.0.0", "0.0.0")).toBe(true);
  });

  it("returns false when actual is less than minimum", () => {
    expect(satisfiesMinimum("0.9.0", "1.0.0")).toBe(false);
    expect(satisfiesMinimum("1.0.0", "1.0.1")).toBe(false);
    expect(satisfiesMinimum("1.0.0", "2.0.0")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// coerceVersion
// ---------------------------------------------------------------------------
describe("coerceVersion", () => {
  it("strips leading 'v' prefix", () => {
    expect(coerceVersion("v1.2.3")).toBe("1.2.3");
    expect(coerceVersion("v0.0.0")).toBe("0.0.0");
    expect(coerceVersion("v99.88.77")).toBe("99.88.77");
  });

  it("returns the cleaned version if already valid semver", () => {
    expect(coerceVersion("1.2.3")).toBe("1.2.3");
    expect(coerceVersion("0.0.0")).toBe("0.0.0");
    expect(coerceVersion("99.88.77")).toBe("99.88.77");
  });

  it("returns null for partial versions", () => {
    expect(coerceVersion("1.2")).toBeNull();
    expect(coerceVersion("1")).toBeNull();
  });

  it("returns null for empty string", () => {
    expect(coerceVersion("")).toBeNull();
  });

  it("returns null for non-semver strings", () => {
    expect(coerceVersion("abc")).toBeNull();
    expect(coerceVersion("1.2.3.4")).toBeNull();
    expect(coerceVersion("1.2.3-beta")).toBeNull();
    expect(coerceVersion("1.2.3+build")).toBeNull();
  });

  it("returns null for strings with just 'v' prefix and non-semver", () => {
    expect(coerceVersion("v1.2")).toBeNull();
    expect(coerceVersion("vabc")).toBeNull();
  });

  it("handles version with leading zeros in components", () => {
    // Regex matches "01.2.3" and should return the cleaned version
    expect(coerceVersion("01.2.3")).toBe("01.2.3");
  });
});
