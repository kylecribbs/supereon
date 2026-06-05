import { describe, it, expect } from "vitest";
import { DocumentGenerator } from "./document.js";
import type { SSPDocument, POAMItem, ControlMapping } from "../types.js";

function createMockControl(overrides: Partial<ControlMapping> = {}): ControlMapping {
  return {
    controlId: "AC-2",
    controlName: "Account Management",
    family: "AC",
    implementation: "OIDC SSO integration with JIT access via AccessRequest CRD.",
    evidenceSources: ["operator/crd/accessrequest.yaml", "policies/opa/access-control/"],
    status: "implemented",
    responsibleParty: "Platform Team",
    lastAssessed: "2026-05-25",
    notes: "",
    ...overrides,
  };
}

function createMockPOAM(overrides: Partial<POAMItem> = {}): POAMItem {
  return {
    id: "POAM-001",
    controlId: "SC-28",
    weakness: "Volume encryption requires CSI driver configuration.",
    severity: "moderate",
    remediationPlan: "Configure CSI driver and encryption keys.",
    scheduledCompletion: "2026-08-25",
    status: "open",
    ...overrides,
  };
}

function createMockSSP(overrides: Partial<SSPDocument> = {}): SSPDocument {
  return {
    systemName: "SecureAI Forge",
    systemId: "FORGE-SECUREAI-FORGE",
    impactLevel: "moderate",
    preparedBy: "Platform Team",
    preparedFor: "Authorizing Official",
    date: "2026-05-25",
    version: "1.0.0",
    controls: [createMockControl()],
    poamItems: [createMockPOAM()],
    ...overrides,
  };
}

describe("DocumentGenerator", () => {
  const generator = new DocumentGenerator();

  describe("generateSSP", () => {
    it("generates a complete SSP document", () => {
      const ssp = createMockSSP();
      const output = generator.generateSSP(ssp);
      expect(output).toBeTruthy();
      expect(typeof output).toBe("string");
    });

    it("includes title page with system name", () => {
      const ssp = createMockSSP();
      const output = generator.generateSSP(ssp);
      expect(output).toContain(ssp.systemName);
      expect(output).toContain("System Security Plan");
    });

    it("includes table of contents", () => {
      const ssp = createMockSSP();
      const output = generator.generateSSP(ssp);
      expect(output).toContain("Table of Contents");
      expect(output).toContain("System Overview");
      expect(output).toContain("Control Implementation Narratives");
    });

    it("includes system overview section", () => {
      const ssp = createMockSSP();
      const output = generator.generateSSP(ssp);
      expect(output).toContain("System Overview");
      expect(output).toContain(ssp.systemName);
    });

    it("includes control narratives section", () => {
      const ssp = createMockSSP();
      const output = generator.generateSSP(ssp);
      expect(output).toContain("Control Implementation Narratives");
    });

    it("includes POAM section", () => {
      const ssp = createMockSSP();
      const output = generator.generateSSP(ssp);
      expect(output).toContain("Plan of Action and Milestones");
    });

    it("includes ATO summary section", () => {
      const ssp = createMockSSP();
      const output = generator.generateSSP(ssp);
      expect(output).toContain("Authorization to Operate");
    });

    it("includes impact level in output", () => {
      const ssp = createMockSSP();
      const output = generator.generateSSP(ssp);
      expect(output).toContain(ssp.impactLevel.toUpperCase());
    });

    it("includes prepared by info", () => {
      const ssp = createMockSSP();
      const output = generator.generateSSP(ssp);
      expect(output).toContain(ssp.preparedBy);
    });

    it("includes prepared for info", () => {
      const ssp = createMockSSP();
      const output = generator.generateSSP(ssp);
      expect(output).toContain(ssp.preparedFor);
    });

    it("renders control implementation details", () => {
      const control = createMockControl({
        implementation: "Custom implementation detail",
      });
      const ssp = createMockSSP({ controls: [control] });
      const output = generator.generateSSP(ssp);
      expect(output).toContain("Custom implementation detail");
    });

    it("renders evidence sources for each control", () => {
      const control = createMockControl({
        evidenceSources: ["path/to/evidence.yaml"],
      });
      const ssp = createMockSSP({ controls: [control] });
      const output = generator.generateSSP(ssp);
      expect(output).toContain("path/to/evidence.yaml");
    });

    it("renders control status", () => {
      const control = createMockControl({ status: "partial" });
      const ssp = createMockSSP({ controls: [control] });
      const output = generator.generateSSP(ssp);
      expect(output).toContain("partial");
    });

    it("renders multiple controls grouped by family", () => {
      const controls: ControlMapping[] = [
        createMockControl({ controlId: "AC-2", family: "AC" }),
        createMockControl({ controlId: "AC-3", controlName: "Access Enforcement", family: "AC" }),
        createMockControl({ controlId: "AU-2", controlName: "Audit Events", family: "AU" }),
      ];
      const ssp = createMockSSP({ controls });
      const output = generator.generateSSP(ssp);
      expect(output).toContain("Family: AC");
      expect(output).toContain("Family: AU");
    });

    it("includes notes when present", () => {
      const control = createMockControl({ notes: "This is a test note" });
      const ssp = createMockSSP({ controls: [control] });
      const output = generator.generateSSP(ssp);
      expect(output).toContain("This is a test note");
    });

    it("does not include notes section when notes are empty", () => {
      const control = createMockControl({ notes: "" });
      const ssp = createMockSSP({ controls: [control] });
      const output = generator.generateSSP(ssp);
      // "Notes:" might appear from the control narrative structure
      // But the content should only have the notes header if notes exist
      expect(output).not.toContain("**Notes:**");
    });

    it("handles empty POAM gracefully", () => {
      const ssp = createMockSSP({ poamItems: [] });
      const output = generator.generateSSP(ssp);
      expect(output).toContain("Plan of Action and Milestones");
      expect(output).toContain("No open POA&M items");
    });

    it("has no empty sections (all sections have content)", () => {
      const ssp = createMockSSP({
        controls: [
          createMockControl({ controlId: "AC-2" }),
          createMockControl({ controlId: "AU-2" }),
        ],
        poamItems: [createMockPOAM()],
      });
      const output = generator.generateSSP(ssp);

      // Split by section headers and check each has content
      const sections = output.split(/\n## /);
      for (const section of sections) {
        const lines = section.trim().split("\n");
        // Skip the title page (no ## prefix) and the header itself
        const contentLines = lines.filter(
          (l) =>
            !l.startsWith("#") &&
            !l.startsWith("---") &&
            l.trim().length > 0
        );
        // The title page may have no ## prefix but still has content
        if (lines[0]?.startsWith("## ")) {
          expect(
            contentLines.length,
            `Section "${lines[0]}" should have content beyond the header`
          ).toBeGreaterThan(0);
        }
      }
    });
  });

  describe("generatePOAM", () => {
    it("generates POAM table with items", () => {
      const items = [createMockPOAM()];
      const output = generator.generatePOAM(items);
      expect(output).toContain("POAM-001");
      expect(output).toContain("SC-28");
    });

    it("generates valid Markdown table", () => {
      const items = [createMockPOAM()];
      const output = generator.generatePOAM(items);
      expect(output).toContain("| ID | Control |");
      expect(output).toContain("|----|");
      expect(output).toContain("| POAM-001 |");
    });

    it("generates no-items message when empty", () => {
      const output = generator.generatePOAM([]);
      expect(output).toContain("No open POA&M items");
    });

    it("handles multiple POAM items", () => {
      const items: POAMItem[] = [
        createMockPOAM({ id: "POAM-001", controlId: "SC-28" }),
        createMockPOAM({ id: "POAM-002", controlId: "AC-2" }),
        createMockPOAM({ id: "POAM-003", controlId: "AU-2" }),
      ];
      const output = generator.generatePOAM(items);
      expect(output).toContain("POAM-001");
      expect(output).toContain("POAM-002");
      expect(output).toContain("POAM-003");
    });

    it("renders different severity levels", () => {
      const items: POAMItem[] = [
        createMockPOAM({ severity: "low" }),
        createMockPOAM({ id: "POAM-002", severity: "moderate" }),
        createMockPOAM({ id: "POAM-003", severity: "high" }),
      ];
      const output = generator.generatePOAM(items);
      expect(output).toContain("low");
      expect(output).toContain("moderate");
      expect(output).toContain("high");
    });
  });

  describe("generateATOSummary", () => {
    it("generates ATO summary with key info", () => {
      const ssp = createMockSSP();
      const output = generator.generateATOSummary(ssp);
      expect(output).toContain(ssp.systemName);
      expect(output).toContain(ssp.impactLevel.toUpperCase());
      expect(output).toContain(ssp.version);
    });

    it("includes control implementation overview table", () => {
      const ssp = createMockSSP();
      const output = generator.generateATOSummary(ssp);
      expect(output).toContain("Control Implementation Overview");
      expect(output).toContain("Implemented");
      expect(output).toContain("Partial");
    });

    it("calculates implementation percentages correctly", () => {
      const controls: ControlMapping[] = [
        createMockControl({ status: "implemented" }),
        createMockControl({ controlId: "AC-3", status: "implemented" }),
        createMockControl({ controlId: "AU-2", status: "partial" }),
        createMockControl({ controlId: "CM-2", status: "planned" }),
      ];
      const ssp = createMockSSP({ controls });
      const output = generator.generateATOSummary(ssp);
      expect(output).toContain("50.0%"); // 2/4 implemented
      expect(output).toContain("25.0%"); // 1/4 partial
      expect(output).toContain("25.0%"); // 1/4 planned
    });

    it("includes recommendation based on open POAM items", () => {
      const ssp = createMockSSP({
        poamItems: [createMockPOAM()],
      });
      const output = generator.generateATOSummary(ssp);
      expect(output).toContain("limited ATO");
    });

    it("recommends full ATO when no open POAM items", () => {
      const controls: ControlMapping[] = [
        createMockControl({ status: "implemented" }),
        createMockControl({ controlId: "AC-3", status: "implemented" }),
      ];
      const ssp = createMockSSP({
        controls,
        poamItems: [],
      });
      const output = generator.generateATOSummary(ssp);
      expect(output).toContain("Full ATO");
    });

    it("includes generated by footer", () => {
      const ssp = createMockSSP();
      const output = generator.generateATOSummary(ssp);
      expect(output).toContain("SSP Generator");
    });
  });
});
