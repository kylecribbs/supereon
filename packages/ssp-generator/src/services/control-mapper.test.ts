import { describe, it, expect } from "vitest";
import { generateControlMapping } from "./control-mapper.js";

describe("generateControlMapping", () => {
  const CONTROL_FAMILIES = ["AC", "AU", "CM", "IA", "IR", "RA", "SC", "SI"];

  it("returns 26 entries for moderate impact level", () => {
    const result = generateControlMapping("moderate");
    expect(result.length).toBe(26);
  });

  it("returns same count for all impact levels", () => {
    expect(generateControlMapping("low").length).toBe(26);
    expect(generateControlMapping("moderate").length).toBe(26);
    expect(generateControlMapping("high").length).toBe(26);
  });

  it("each entry has all required fields", () => {
    const result = generateControlMapping("moderate");
    for (const entry of result) {
      expect(entry).toHaveProperty("controlId");
      expect(entry).toHaveProperty("controlName");
      expect(entry).toHaveProperty("family");
      expect(entry).toHaveProperty("implementation");
      expect(entry).toHaveProperty("evidenceSources");
      expect(entry).toHaveProperty("status");
      expect(entry).toHaveProperty("responsibleParty");
      expect(entry).toHaveProperty("lastAssessed");
      expect(entry).toHaveProperty("notes");

      expect(typeof entry.controlId).toBe("string");
      expect(entry.controlId).toMatch(/^[A-Z]{2}-\d+$/);
      expect(typeof entry.controlName).toBe("string");
      expect(entry.controlName.length).toBeGreaterThan(0);
      expect(typeof entry.family).toBe("string");
      expect(entry.family.length).toBeGreaterThan(0);
      expect(typeof entry.implementation).toBe("string");
      expect(entry.implementation.length).toBeGreaterThan(10);
      expect(Array.isArray(entry.evidenceSources)).toBe(true);
      expect(["implemented", "partial", "planned", "not-applicable"]).toContain(
        entry.status
      );
      expect(typeof entry.responsibleParty).toBe("string");
      expect(entry.responsibleParty.length).toBeGreaterThan(0);
      expect(typeof entry.lastAssessed).toBe("string");
    }
  });

  it("controls have evidence sources", () => {
    const result = generateControlMapping("moderate");
    for (const entry of result) {
      expect(
        entry.evidenceSources.length,
        `${entry.controlId} should have at least one evidence source`
      ).toBeGreaterThanOrEqual(1);
    }
  });

  it("status varies by impact level", () => {
    const low = generateControlMapping("low");
    const moderate = generateControlMapping("moderate");

    // Low should have more partial/planned entries than moderate
    const lowNonImplemented = low.filter((c) => c.status !== "implemented").length;
    const modNonImplemented = moderate.filter(
      (c) => c.status !== "implemented"
    ).length;
    expect(lowNonImplemented).toBeGreaterThanOrEqual(modNonImplemented);
  });

  it("all control families are represented", () => {
    const result = generateControlMapping("moderate");
    const families = new Set(result.map((c) => c.family));
    for (const family of CONTROL_FAMILIES) {
      expect(
        families.has(family),
        `Expected control family ${family} to be represented`
      ).toBe(true);
    }
  });

  it("each family has at least one control", () => {
    const result = generateControlMapping("moderate");
    const familyCounts = new Map<string, number>();
    for (const entry of result) {
      familyCounts.set(
        entry.family,
        (familyCounts.get(entry.family) ?? 0) + 1
      );
    }
    for (const [family, count] of familyCounts) {
      expect(
        count,
        `Family ${family} should have at least 1 control`
      ).toBeGreaterThanOrEqual(1);
    }
  });

  it("returns unique control IDs", () => {
    const result = generateControlMapping("moderate");
    const ids = result.map((c) => c.controlId);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(ids.length);
  });

  it("implementation descriptions are meaningful", () => {
    const result = generateControlMapping("moderate");
    for (const entry of result) {
      expect(
        entry.implementation.length,
        `${entry.controlId} implementation description should be detailed (>= 50 chars)`
      ).toBeGreaterThanOrEqual(50);
    }
  });

  it("control IDs follow NIST naming convention", () => {
    const result = generateControlMapping("moderate");
    for (const entry of result) {
      expect(entry.controlId).toMatch(/^(AC|AU|CM|IA|IR|RA|SC|SI)-\d+$/);
    }
  });

  it("all control entries have exactly one status value", () => {
    const result = generateControlMapping("moderate");
    const validStatuses = ["implemented", "partial", "planned", "not-applicable"];
    for (const entry of result) {
      expect(validStatuses).toContain(entry.status);
    }
  });
});
