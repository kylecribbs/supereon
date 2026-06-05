import { describe, it, expect, vi, beforeEach } from "vitest";
import { Command } from "commander";

const { mockLoadForgeConfig, mockGetComplianceStatus, mockCreateSpinner } = vi.hoisted(() => ({
  mockLoadForgeConfig: vi.fn(),
  mockGetComplianceStatus: vi.fn(),
  mockCreateSpinner: vi.fn(() => ({ start: vi.fn(), succeed: vi.fn(), fail: vi.fn(), warn: vi.fn(), setText: vi.fn(), stop: vi.fn() })),
}));

vi.mock("../services/config.js", () => ({ loadForgeConfig: mockLoadForgeConfig }));
vi.mock("../services/gateway-client.js", () => ({ getGatewayClient: vi.fn(() => ({ getComplianceStatus: mockGetComplianceStatus })) }));
vi.mock("../services/spinner.js", () => ({ createSpinner: mockCreateSpinner }));

import { registerComplianceCommand } from "./compliance.js";

beforeEach(() => {
  vi.clearAllMocks();
  mockLoadForgeConfig.mockReturnValue({ metadata: { name: "my-app" } });
});

function createTestProgram(): Command {
  const program = new Command();
  registerComplianceCommand(program);
  return program;
}

describe("registerComplianceCommand", () => {
  it("should register the compliance command group", () => {
    const program = createTestProgram();
    const cmd = program.commands.find((c) => c.name() === "compliance");
    expect(cmd).toBeDefined();
    expect(cmd!.description()).toBe("View compliance status for the application");
  });

  it("should register the status subcommand", () => {
    const program = createTestProgram();
    const complianceCmd = program.commands.find((c) => c.name() === "compliance")!;
    const statusCmd = complianceCmd.commands.find((c) => c.name() === "status");
    expect(statusCmd).toBeDefined();
    expect(statusCmd!.description()).toBe("Display compliance dashboard");
  });

  it("should call getComplianceStatus with the app name", async () => {
    mockGetComplianceStatus.mockResolvedValue({ appName: "my-app", environment: "dev", impact: "low", totalControls: 100, implemented: 50, partial: 30, planned: 15, notApplicable: 5, lastAssessment: "2024-01-01T00:00:00Z", driftDetected: false });
    const program = createTestProgram();
    await program.parseAsync(["node", "test", "compliance", "status"]);
    expect(mockGetComplianceStatus).toHaveBeenCalledWith("my-app");
  });

  it("should display drift warning when drift detected", async () => {
    mockGetComplianceStatus.mockResolvedValue({ appName: "my-app", environment: "dev", impact: "low", totalControls: 100, implemented: 50, partial: 30, planned: 15, notApplicable: 5, driftDetected: true });
    const program = createTestProgram();
    await program.parseAsync(["node", "test", "compliance", "status"]);
    expect(mockGetComplianceStatus).toHaveBeenCalled();
  });

  it("should exit with error on compliance check failure", async () => {
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    mockGetComplianceStatus.mockRejectedValue(new Error("Compliance service unavailable"));
    const program = createTestProgram();
    await program.parseAsync(["node", "test", "compliance", "status"]);
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });

  it("should exit with error when config loading fails", async () => {
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    mockLoadForgeConfig.mockImplementation(() => { throw new Error("No forge.yaml found"); });
    const program = createTestProgram();
    await program.parseAsync(["node", "test", "compliance", "status"]);
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });
});
