import { describe, it, expect } from "vitest";
// vscode is aliased to our mock via vitest.config.ts

describe("Extension activation", () => {
  it("should export activate and deactivate functions", async () => {
    const mod = await import("./extension");
    expect(typeof mod.activate).toBe("function");
    expect(typeof mod.deactivate).toBe("function");
  });

  it("should register all commands on activation", async () => {
    const vscode = await import("vscode");
    const mod = await import("./extension");

    const mockContext = {
      subscriptions: [] as any[],
    };

    mod.activate(mockContext);

    // Should have subscriptions for: 5 commands + 1 hover + events + status bar
    expect(mockContext.subscriptions.length).toBeGreaterThanOrEqual(8);

    // Verify commands were registered
    expect(vscode.commands.registerCommand).toHaveBeenCalledWith(
      "forge.init",
      expect.any(Function),
    );
    expect(vscode.commands.registerCommand).toHaveBeenCalledWith(
      "forge.build",
      expect.any(Function),
    );
    expect(vscode.commands.registerCommand).toHaveBeenCalledWith(
      "forge.deploy",
      expect.any(Function),
    );
    expect(vscode.commands.registerCommand).toHaveBeenCalledWith(
      "forge.install",
      expect.any(Function),
    );
    expect(vscode.commands.registerCommand).toHaveBeenCalledWith(
      "forge.compliance",
      expect.any(Function),
    );
  });

  it("should register hover provider for forge.yaml", async () => {
    const vscode = await import("vscode");

    const mockContext = {
      subscriptions: [] as any[],
    };

    // Clear previous calls
    (vscode.languages.registerHoverProvider as any).mockClear();

    const mod = await import("./extension");
    mod.activate(mockContext);

    expect(vscode.languages.registerHoverProvider).toHaveBeenCalledWith(
      { pattern: "**/forge.yaml" },
      expect.any(Object),
    );
  });
});
