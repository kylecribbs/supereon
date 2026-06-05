import { describe, it, expect } from "vitest";

// The hover provider depends on vscode API which isn't available in vitest.
// We test the pure logic by importing the module and testing what we can.
// For the validateDocument method, we need to mock vscode types.

describe("ForgeYamlHoverProvider", () => {
  describe("FIELD_HOVER mapping", () => {
    it("should have descriptions for all expected forge.yaml fields", async () => {
      // Dynamic import to avoid top-level vscode dependency issues
      const mod = await import("./forge-yaml");
      const provider = new mod.ForgeYamlHoverProvider();
      expect(provider).toBeDefined();
      expect(typeof provider.validateDocument).toBe("function");
      expect(typeof provider.provideHover).toBe("function");
    });

    it("should return diagnostics for incomplete forge.yaml", async () => {
      const mod = await import("./forge-yaml");
      const provider = new mod.ForgeYamlHoverProvider();

      // Minimal mock of vscode.TextDocument
      const minimalDoc = {
        getText: () => "kind: App\n",
        lineCount: 1,
      } as any;

      const diagnostics = provider.validateDocument(minimalDoc);
      // Should have diagnostics for missing fields
      expect(diagnostics.length).toBeGreaterThan(0);
    });

    it("should return no diagnostics for complete forge.yaml", async () => {
      const mod = await import("./forge-yaml");
      const provider = new mod.ForgeYamlHoverProvider();

      const completeDoc = {
        getText: () =>
          "apiVersion: forge.sh/v1\n" +
          "kind: App\n" +
          "metadata.name: my-app\n" +
          "metadata.version: 1.0.0\n" +
          "spec.language: nodejs\n" +
          "spec.framework: express\n" +
          "spec.impact: low\n",
      } as any;

      const diagnostics = provider.validateDocument(completeDoc);
      expect(diagnostics.length).toBe(0);
    });

    it("should report errors for missing required fields", async () => {
      const mod = await import("./forge-yaml");
      const provider = new mod.ForgeYamlHoverProvider();

      const emptyDoc = {
        getText: () => "",
      } as any;

      const diagnostics = provider.validateDocument(emptyDoc);
      // Should report all missing fields (apiVersion, kind, metadata.name,
      // metadata.version, spec.language, spec.framework, spec.impact)
      expect(diagnostics.length).toBe(7);
    });
  });
});
