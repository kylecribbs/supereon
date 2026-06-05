import { describe, it, expect, beforeEach } from "vitest";

describe("CompliancePanel", () => {
  beforeEach(async () => {
    // Reset the static panel between tests
    const mod = await import("./compliance");
    // Access private static via any
    (mod.CompliancePanel as any).panel = undefined;
  });

  describe("HTML generation", () => {
    it("should render compliance dashboard with control families", async () => {
      const mod = await import("./compliance");

      let capturedHtml = "";
      const mockPanel = {
        reveal: () => {},
        onDidDispose: (_cb: () => void) => {},
        webview: {
          get html() { return capturedHtml; },
          set html(v: string) { capturedHtml = v; },
        },
      };

      const mockCreate = () => mockPanel as any;

      mod.CompliancePanel.render(mockCreate, {
        appName: "test-app",
        environment: "staging",
        totalControls: 100,
        implemented: 60,
        partial: 15,
        planned: 20,
        notApplicable: 5,
      });

      expect(capturedHtml).toContain("Compliance Dashboard");
      expect(capturedHtml).toContain("test-app");
      expect(capturedHtml).toContain("staging");
      expect(capturedHtml).toContain("60"); // implemented
      expect(capturedHtml).toContain("100"); // total
    });

    it("should include all NIST 800-53 control families", async () => {
      const mod = await import("./compliance");

      let capturedHtml = "";
      const mockPanel = {
        reveal: () => {},
        onDidDispose: () => {},
        webview: {
          get html() { return capturedHtml; },
          set html(v: string) { capturedHtml = v; },
        },
      };

      mod.CompliancePanel.render(() => mockPanel as any, {
        appName: "app",
        environment: "dev",
        totalControls: 50,
        implemented: 0,
        partial: 0,
        planned: 50,
        notApplicable: 0,
      });

      const expectedFamilies = [
        "AC", "AU", "AT", "CM", "CP", "IA", "IR", "MA", "MP",
        "PS", "PE", "PL", "PM", "RA", "CA", "SC", "SI", "SA",
      ];
      for (const family of expectedFamilies) {
        expect(capturedHtml).toContain(family);
      }
    });

    it("should show error banner when error is present", async () => {
      const mod = await import("./compliance");

      let capturedHtml = "";
      const mockPanel = {
        reveal: () => {},
        onDidDispose: () => {},
        webview: {
          get html() { return capturedHtml; },
          set html(v: string) { capturedHtml = v; },
        },
      };

      mod.CompliancePanel.render(() => mockPanel as any, {
        error: "Failed to connect to gateway",
        appName: "app",
        environment: "dev",
      });

      expect(capturedHtml).toContain("error-banner");
      expect(capturedHtml).toContain("Failed to connect to gateway");
    });

    it("should calculate percentage correctly", async () => {
      const mod = await import("./compliance");

      let capturedHtml = "";
      const mockPanel = {
        reveal: () => {},
        onDidDispose: () => {},
        webview: {
          get html() { return capturedHtml; },
          set html(v: string) { capturedHtml = v; },
        },
      };

      mod.CompliancePanel.render(() => mockPanel as any, {
        appName: "app",
        environment: "dev",
        totalControls: 100,
        implemented: 40,
        partial: 10,
        planned: 40,
        notApplicable: 10,
      });

      // (40 implemented + 10 partial) / (100 - 10 N/A) = 50/90 ≈ 56%
      expect(capturedHtml).toContain("56%");
    });
  });
});
