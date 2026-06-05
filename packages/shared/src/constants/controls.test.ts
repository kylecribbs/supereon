import { describe, it, expect } from "vitest";
import {
  NIST_800_53_CONTROLS,
  getControl,
  listControlIds,
  listControlsByFamily,
} from "./controls.js";

describe("NIST_800_53_CONTROLS", () => {
  it("contains exactly the expected number of controls", () => {
    const ids = Object.keys(NIST_800_53_CONTROLS);
    expect(ids.length).toBe(26);
  });

  it("every control has the required fields", () => {
    for (const [id, ctrl] of Object.entries(NIST_800_53_CONTROLS)) {
      expect(ctrl).toBeDefined();
      expect(typeof ctrl.title).toBe("string");
      expect(ctrl.title.length).toBeGreaterThan(0);
      expect(typeof ctrl.implementation).toBe("string");
      expect(ctrl.implementation.length).toBeGreaterThan(0);
      expect(typeof ctrl.family).toBe("string");
      expect(ctrl.family.length).toBeGreaterThan(0);
    }
  });

  it("every control ID matches its family prefix", () => {
    for (const [id, ctrl] of Object.entries(NIST_800_53_CONTROLS)) {
      const familyPrefix = id.split("-")[0];
      expect(ctrl.family).toBe(familyPrefix);
    }
  });

  it("every control ID matches the expected pattern XX-#", () => {
    for (const id of Object.keys(NIST_800_53_CONTROLS)) {
      expect(id).toMatch(/^[A-Z]{2}-\d+$/);
    }
  });

  it("has known control AC-2 with Account Management", () => {
    const ctrl = NIST_800_53_CONTROLS["AC-2"];
    expect(ctrl).toBeDefined();
    expect(ctrl.title).toBe("Account Management");
    expect(ctrl.family).toBe("AC");
    expect(ctrl.implementation).toContain("RBAC");
  });
});

describe("getControl", () => {
  it("returns the control for a valid ID", () => {
    const result = getControl("AC-2");
    expect(result).toBeDefined();
    expect(result!.title).toBe("Account Management");
    expect(result!.family).toBe("AC");
  });

  it("returns the control for IA-5", () => {
    const result = getControl("IA-5");
    expect(result).toBeDefined();
    expect(result!.title).toBe("Authenticator Management");
    expect(result!.family).toBe("IA");
  });

  it("returns undefined for a non-existent control", () => {
    expect(getControl("NONEXISTENT")).toBeUndefined();
  });

  it("returns undefined for an empty string", () => {
    expect(getControl("")).toBeUndefined();
  });

  it("is case-sensitive", () => {
    expect(getControl("ac-2")).toBeUndefined();
  });
});

describe("listControlIds", () => {
  it("returns an array of all control IDs", () => {
    const ids = listControlIds();
    expect(Array.isArray(ids)).toBe(true);
    expect(ids.length).toBe(26);
  });

  it("every ID matches the pattern XX-#", () => {
    const ids = listControlIds();
    for (const id of ids) {
      expect(id).toMatch(/^[A-Z]{2}-\d+$/);
    }
  });

  it("contains all expected families", () => {
    const ids = listControlIds();
    const families = new Set(ids.map((id) => id.split("-")[0]));
    expect(families).toEqual(new Set(["AC", "AU", "CM", "IA", "IR", "RA", "SC", "SI"]));
  });

  it("does not contain duplicates", () => {
    const ids = listControlIds();
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("listControlsByFamily", () => {
  it("returns AC controls for family AC", () => {
    const result = listControlsByFamily("AC");
    expect(result).toEqual(["AC-2", "AC-3", "AC-4", "AC-6", "AC-7"]);
  });

  it("returns AU controls for family AU", () => {
    const result = listControlsByFamily("AU");
    expect(result).toEqual(["AU-2", "AU-3", "AU-6", "AU-12"]);
  });

  it("returns SI controls for family SI", () => {
    const result = listControlsByFamily("SI");
    expect(result).toEqual(["SI-4", "SI-7", "SI-12"]);
  });

  it("returns SC controls for family SC", () => {
    const result = listControlsByFamily("SC");
    expect(result).toEqual(["SC-7", "SC-8", "SC-12", "SC-13", "SC-28"]);
  });

  it("returns empty array for a non-existent family", () => {
    expect(listControlsByFamily("ZZ")).toEqual([]);
  });

  it("returns empty array for a single letter", () => {
    expect(listControlsByFamily("A")).toEqual([]);
  });

  it("is case-insensitive (lowercase input)", () => {
    const upper = listControlsByFamily("AC");
    const lower = listControlsByFamily("ac");
    expect(lower).toEqual(upper);
  });

  it("is case-insensitive (mixed case input)", () => {
    const upper = listControlsByFamily("AC");
    const mixed = listControlsByFamily("aC");
    expect(mixed).toEqual(upper);
  });

  it("returns empty array for empty string", () => {
    expect(listControlsByFamily("")).toEqual([]);
  });

  it("returns all controls grouped by their families collectively", () => {
    const allIds = listControlIds();
    const families = [...new Set(allIds.map((id) => id.split("-")[0]))];
    const grouped = families.flatMap((f) => listControlsByFamily(f));
    expect(grouped.sort()).toEqual(allIds.sort());
  });
});
