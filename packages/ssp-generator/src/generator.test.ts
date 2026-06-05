import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { SSPGenerator } from "./generator.js";

describe("SSPGenerator", () => {
  const generator = new SSPGenerator();
  const outputDir = path.join(tmpdir(), "ssp-generator-test-output");

  afterAll(async () => {
    await fs.rm(outputDir, { recursive: true, force: true });
  });

  describe("generate", () => {
    it("generates an SSP document", async () => {
      const ssp = await generator.generate({
        systemName: "Test System",
        impactLevel: "moderate",
      });
      expect(ssp).toBeDefined();
      expect(ssp.systemName).toBe("Test System");
      expect(ssp.impactLevel).toBe("moderate");
    });

    it("includes all required top-level fields", async () => {
      const ssp = await generator.generate({
        systemName: "Test System",
        impactLevel: "low",
      });
      expect(ssp).toHaveProperty("systemName");
      expect(ssp).toHaveProperty("systemId");
      expect(ssp).toHaveProperty("impactLevel");
      expect(ssp).toHaveProperty("preparedBy");
      expect(ssp).toHaveProperty("preparedFor");
      expect(ssp).toHaveProperty("date");
      expect(ssp).toHaveProperty("version");
      expect(ssp).toHaveProperty("controls");
      expect(ssp).toHaveProperty("poamItems");
    });

    it("generates controls for moderate impact level", async () => {
      const ssp = await generator.generate({
        systemName: "Test",
        impactLevel: "moderate",
      });
      expect(ssp.controls.length).toBe(26);
    });

    it("generates controls for low impact level", async () => {
      const ssp = await generator.generate({
        systemName: "Test",
        impactLevel: "low",
      });
      expect(ssp.controls.length).toBe(26);
    });

    it("generates controls for high impact level", async () => {
      const ssp = await generator.generate({
        systemName: "Test",
        impactLevel: "high",
      });
      expect(ssp.controls.length).toBe(26);
    });

    it("generates POAM items for non-implemented controls", async () => {
      const ssp = await generator.generate({
        systemName: "Test",
        impactLevel: "low",
      });
      const nonImplemented = ssp.controls.filter(
        (c) => c.status !== "implemented"
      );
      expect(ssp.poamItems.length).toBeGreaterThanOrEqual(
        nonImplemented.length
      );
    });

    it("sets system ID based on system name", async () => {
      const ssp = await generator.generate({
        systemName: "My Test System",
        impactLevel: "high",
      });
      expect(ssp.systemId).toContain("MY-TEST-SYSTEM");
    });

    it("uses custom preparedBy when provided", async () => {
      const ssp = await generator.generate({
        systemName: "Test",
        impactLevel: "moderate",
        preparedBy: "Security Team",
      });
      expect(ssp.preparedBy).toBe("Security Team");
    });

    it("uses custom preparedFor when provided", async () => {
      const ssp = await generator.generate({
        systemName: "Test",
        impactLevel: "moderate",
        preparedFor: "CISO",
      });
      expect(ssp.preparedFor).toBe("CISO");
    });

    it("uses defaults for preparedBy and preparedFor", async () => {
      const ssp = await generator.generate({
        systemName: "Test",
        impactLevel: "moderate",
      });
      expect(ssp.preparedBy).toBeTruthy();
      expect(ssp.preparedFor).toBeTruthy();
    });

    it("generates controls with evidence sources for all entries", async () => {
      const ssp = await generator.generate({
        systemName: "Test",
        impactLevel: "moderate",
      });
      for (const ctrl of ssp.controls) {
        expect(
          ctrl.evidenceSources.length,
          `${ctrl.controlId} should have evidence sources`
        ).toBeGreaterThanOrEqual(1);
      }
    });

    it("low impact generates more POAM items than high", async () => {
      const low = await generator.generate({
        systemName: "Test",
        impactLevel: "low",
      });
      const high = await generator.generate({
        systemName: "Test",
        impactLevel: "high",
      });
      expect(low.poamItems.length).toBeGreaterThanOrEqual(
        high.poamItems.length
      );
    });
  });

  describe("writeToFile", () => {
    it("writes SSP document files to output directory", async () => {
      const ssp = await generator.generate({
        systemName: "Write Test",
        impactLevel: "moderate",
      });
      const files = await generator.writeToFile(ssp, outputDir);
      expect(files.length).toBeGreaterThanOrEqual(2); // README.md + ato-summary.md + poam.md
    });

    it("writes README.md with SSP content", async () => {
      const ssp = await generator.generate({
        systemName: "Write Test",
        impactLevel: "moderate",
      });
      await generator.writeToFile(ssp, outputDir);
      const content = await fs.readFile(
        path.join(outputDir, "README.md"),
        "utf-8"
      );
      expect(content).toContain("System Security Plan");
      expect(content).toContain("Write Test");
    });

    it("writes ato-summary.md", async () => {
      const ssp = await generator.generate({
        systemName: "Write Test",
        impactLevel: "moderate",
      });
      await generator.writeToFile(ssp, outputDir);
      const content = await fs.readFile(
        path.join(outputDir, "ato-summary.md"),
        "utf-8"
      );
      expect(content).toContain("ATO");
    });

    it("writes poam.md when there are POAM items", async () => {
      const ssp = await generator.generate({
        systemName: "Write Test",
        impactLevel: "low", // low has more partial/planned
      });
      const files = await generator.writeToFile(ssp, outputDir);
      const hasPoam = files.some((f) => f.endsWith("poam.md"));
      expect(hasPoam).toBe(true);
    });

    it("creates output directory if it does not exist", async () => {
      const nestedDir = path.join(tmpdir(), "ssp-test", "nested", "output");
      const ssp = await generator.generate({
        systemName: "Dir Test",
        impactLevel: "high",
      });
      const files = await generator.writeToFile(ssp, nestedDir);
      expect(files.length).toBeGreaterThan(0);
      await fs.rm(path.join(tmpdir(), "ssp-test"), {
        recursive: true,
        force: true,
      });
    });
  });
});
