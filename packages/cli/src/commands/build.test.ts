import { describe, it, expect, vi, beforeEach } from "vitest";
import { Command } from "commander";

const { mockLoadForgeConfig, mockGetProjectRoot, mockBuildImage, mockTagImage, mockScanImage } = vi.hoisted(() => ({
  mockLoadForgeConfig: vi.fn(),
  mockGetProjectRoot: vi.fn(),
  mockBuildImage: vi.fn(),
  mockTagImage: vi.fn(),
  mockScanImage: vi.fn(),
}));

vi.mock("../services/config.js", () => ({
  loadForgeConfig: mockLoadForgeConfig,
  getProjectRoot: mockGetProjectRoot,
}));
vi.mock("../services/docker.js", () => ({
  buildImage: mockBuildImage,
  tagImage: mockTagImage,
  scanImage: mockScanImage,
}));

import { registerBuildCommand } from "./build.js";

beforeEach(() => {
  vi.clearAllMocks();
  mockGetProjectRoot.mockReturnValue("/project");
  mockLoadForgeConfig.mockReturnValue({ metadata: { name: "my-app", version: "1.0.0" }, spec: { impact: "low" } });
  mockBuildImage.mockResolvedValue("sha256:abc123");
  mockTagImage.mockResolvedValue(undefined);
  mockScanImage.mockResolvedValue({ critical: 0, high: 0, medium: 0, low: 0, summary: "Found 0 critical, 0 high, 0 medium, 0 low" });
});

function createTestProgram(): Command {
  const program = new Command();
  registerBuildCommand(program);
  return program;
}

describe("registerBuildCommand", () => {
  it("should register the build command", () => {
    const program = createTestProgram();
    const cmd = program.commands.find((c) => c.name() === "build");
    expect(cmd).toBeDefined();
    expect(cmd!.description()).toBe("Build and scan the application container image");
  });

  it("should call buildImage with project root and local tag", async () => {
    const program = createTestProgram();
    await program.parseAsync(["node", "test", "build"]);
    expect(mockBuildImage).toHaveBeenCalledWith("/project", "my-app:1.0.0");
  });

  it("should call tagImage with local and harbor tags", async () => {
    const program = createTestProgram();
    await program.parseAsync(["node", "test", "build"]);
    expect(mockTagImage).toHaveBeenCalledWith("my-app:1.0.0", "harbor.forge.sh/forge/my-app:1.0.0");
  });

  it("should call scanImage with the local tag", async () => {
    const program = createTestProgram();
    await program.parseAsync(["node", "test", "build"]);
    expect(mockScanImage).toHaveBeenCalledWith("my-app:1.0.0");
  });

  it("should use custom harbor URL from env", async () => {
    const orig = process.env.FORGE_HARBOR_URL;
    process.env.FORGE_HARBOR_URL = "registry.example.com";
    const program = createTestProgram();
    await program.parseAsync(["node", "test", "build"]);
    expect(mockTagImage).toHaveBeenCalledWith("my-app:1.0.0", "registry.example.com/forge/my-app:1.0.0");
    process.env.FORGE_HARBOR_URL = orig;
  });

  it("should exit with error when build fails", async () => {
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    mockBuildImage.mockRejectedValue(new Error("Docker build failed"));
    const program = createTestProgram();
    await program.parseAsync(["node", "test", "build"]);
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });

  it("should exit with error when config loading fails", async () => {
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    mockGetProjectRoot.mockImplementation(() => { throw new Error("No forge.yaml found"); });
    const program = createTestProgram();
    await program.parseAsync(["node", "test", "build"]);
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });
});
