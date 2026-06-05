import { describe, it, expect, vi, beforeEach } from "vitest";
import { Command } from "commander";

const { mockLoadForgeConfig, mockSaveForgeConfig, mockGetProjectRoot, mockExecSync, mockRequestLibraryApproval, mockCreateSpinner, mockInquirer } = vi.hoisted(() => ({
  mockLoadForgeConfig: vi.fn(),
  mockSaveForgeConfig: vi.fn(),
  mockGetProjectRoot: vi.fn(),
  mockExecSync: vi.fn(),
  mockRequestLibraryApproval: vi.fn(),
  mockCreateSpinner: vi.fn(() => ({ start: vi.fn(), succeed: vi.fn(), fail: vi.fn(), warn: vi.fn(), setText: vi.fn(), stop: vi.fn() })),
  mockInquirer: { prompt: vi.fn() },
}));

vi.mock("../services/config.js", () => ({ loadForgeConfig: mockLoadForgeConfig, saveForgeConfig: mockSaveForgeConfig, getProjectRoot: mockGetProjectRoot }));
vi.mock("../services/gateway-client.js", () => ({ getGatewayClient: vi.fn(() => ({ requestLibraryApproval: mockRequestLibraryApproval })) }));
vi.mock("../services/spinner.js", () => ({ createSpinner: mockCreateSpinner }));
vi.mock("node:child_process", () => ({ execSync: mockExecSync }));
vi.mock("inquirer", () => ({ default: mockInquirer, prompt: mockInquirer.prompt }));

/**
 * Returns valid ConfigMap JSON data for the approved-libs ConfigMap.
 * Includes the packages used in these tests.
 */
function approvedLibsJson(): string {
  return JSON.stringify({
    python: [
      { name: "fastapi", versionRange: ">=0.100.0", license: "MIT", approvedBy: "platform-team", approvedAt: "2026-01-01" },
    ],
    node: [
      { name: "express", versionRange: ">=4.18.0", license: "MIT", approvedBy: "platform-team", approvedAt: "2026-01-01" },
    ],
  });
}

import { registerInstallCommand } from "./install.js";

beforeEach(() => {
  vi.clearAllMocks();
  mockGetProjectRoot.mockReturnValue("/project");
  mockLoadForgeConfig.mockReturnValue({ metadata: { name: "my-app", version: "1.0.0" }, spec: { language: "nodejs", dependencies: [] } });
});

function createTestProgram(): Command {
  const program = new Command();
  registerInstallCommand(program);
  return program;
}

describe("registerInstallCommand", () => {
  it("should register the add command", () => {
    const program = createTestProgram();
    const cmd = program.commands.find((c) => c.name() === "add");
    expect(cmd).toBeDefined();
    expect(cmd!.description()).toBe("Install an approved library or request approval");
  });

  it("should install an approved nodejs package via npm", async () => {
    // First execSync call (approved-libs ConfigMap) returns valid JSON with express
    mockExecSync.mockReturnValueOnce(approvedLibsJson());
    mockExecSync.mockReturnValueOnce(Buffer.from(""));
    await createTestProgram().parseAsync(["node", "test", "add", "express"]).catch(() => {});
    expect(mockExecSync).toHaveBeenCalledWith("npm install express", { cwd: "/project", stdio: "pipe" });
    expect(mockSaveForgeConfig).toHaveBeenCalled();
  });

  it("should install an approved python package via pip", async () => {
    mockLoadForgeConfig.mockReturnValue({ metadata: { name: "my-app", version: "1.0.0" }, spec: { language: "python", dependencies: [] } });
    mockExecSync.mockReturnValueOnce(approvedLibsJson());
    mockExecSync.mockReturnValueOnce(Buffer.from(""));
    await createTestProgram().parseAsync(["node", "test", "add", "fastapi"]).catch(() => {});
    expect(mockExecSync).toHaveBeenCalledWith("pip install fastapi", { cwd: "/project", stdio: "pipe" });
  });

  it("should install with --version flag for npm", async () => {
    mockExecSync.mockReturnValueOnce(approvedLibsJson());
    mockExecSync.mockReturnValueOnce(Buffer.from(""));
    await createTestProgram().parseAsync(["node", "test", "add", "express", "--version", "4.18.0"]).catch(() => {});
    expect(mockExecSync).toHaveBeenCalledWith("npm install express@4.18.0", { cwd: "/project", stdio: "pipe" });
  });

  it("should install with version for pip", async () => {
    mockLoadForgeConfig.mockReturnValue({ metadata: { name: "my-app", version: "1.0.0" }, spec: { language: "python", dependencies: [] } });
    mockExecSync.mockReturnValueOnce(approvedLibsJson());
    mockExecSync.mockReturnValueOnce(Buffer.from(""));
    await createTestProgram().parseAsync(["node", "test", "add", "fastapi", "--version", "0.100.0"]).catch(() => {});
    expect(mockExecSync).toHaveBeenCalledWith("pip install fastapi==0.100.0", { cwd: "/project", stdio: "pipe" });
  });

  it("should update existing dependency entry", async () => {
    mockLoadForgeConfig.mockReturnValue({ metadata: { name: "my-app", version: "1.0.0" }, spec: { language: "nodejs", dependencies: [{ name: "express", version: "4.17.0", approved: false }] } });
    mockExecSync.mockReturnValueOnce(approvedLibsJson());
    mockExecSync.mockReturnValueOnce(Buffer.from(""));
    await createTestProgram().parseAsync(["node", "test", "add", "express", "--version", "4.18.0"]).catch(() => {});
    expect(mockSaveForgeConfig).toHaveBeenCalledWith(expect.objectContaining({ spec: expect.objectContaining({ dependencies: [expect.objectContaining({ name: "express", version: "4.18.0", approved: true })] }) }), "/project");
  });

  it("should prompt for reason and call requestLibraryApproval when package is not approved", async () => {
    // Return empty JSON (no approved packages) so not-approved-pkg is not found
    mockExecSync.mockReturnValueOnce("{}");
    mockInquirer.prompt.mockResolvedValue({ reason: "needed for work" });
    mockRequestLibraryApproval.mockResolvedValue({ id: "ar-1", packageName: "not-approved-pkg", status: "pending", requestedAt: "2024-01-01T00:00:00Z" });
    await createTestProgram().parseAsync(["node", "test", "add", "not-approved-pkg"]).catch(() => {});
    expect(mockInquirer.prompt).toHaveBeenCalled();
    expect(mockRequestLibraryApproval).toHaveBeenCalledWith("not-approved-pkg", "latest", "needed for work");
  });

  it("should handle approval request failure gracefully", async () => {
    mockExecSync.mockReturnValueOnce("{}");
    mockInquirer.prompt.mockResolvedValue({ reason: "testing" });
    mockRequestLibraryApproval.mockRejectedValue(new Error("Gateway unreachable"));
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    await createTestProgram().parseAsync(["node", "test", "add", "not-approved-pkg"]).catch(() => {});
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });

  it("should handle install failure gracefully", async () => {
    mockExecSync.mockReturnValueOnce(approvedLibsJson());
    mockExecSync.mockImplementation(() => { throw new Error("npm install failed"); });
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    await createTestProgram().parseAsync(["node", "test", "add", "express"]).catch(() => {});
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });

  it("should handle config loading failure", async () => {
    mockGetProjectRoot.mockImplementation(() => { throw new Error("No forge.yaml found"); });
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    await createTestProgram().parseAsync(["node", "test", "add", "express"]).catch(() => {});
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });
});
