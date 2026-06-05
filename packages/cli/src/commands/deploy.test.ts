import { describe, it, expect, vi, beforeEach } from "vitest";
import { Command } from "commander";

const { mockLoadForgeConfig, mockGetProjectRoot, mockDeploy, mockGetStatus, mockCreateSpinner } = vi.hoisted(() => ({
  mockLoadForgeConfig: vi.fn(),
  mockGetProjectRoot: vi.fn(),
  mockDeploy: vi.fn(),
  mockGetStatus: vi.fn(),
  mockCreateSpinner: vi.fn(() => ({ start: vi.fn(), succeed: vi.fn(), fail: vi.fn(), warn: vi.fn(), setText: vi.fn(), stop: vi.fn() })),
}));

vi.mock("../services/config.js", () => ({ loadForgeConfig: mockLoadForgeConfig, getProjectRoot: mockGetProjectRoot }));
vi.mock("../services/gateway-client.js", () => ({ getGatewayClient: vi.fn(() => ({ deploy: mockDeploy, getStatus: mockGetStatus })) }));
vi.mock("../services/spinner.js", () => ({ createSpinner: mockCreateSpinner }));

import { registerDeployCommand } from "./deploy.js";

beforeEach(() => {
  vi.clearAllMocks();
  mockGetProjectRoot.mockReturnValue("/project");
  mockLoadForgeConfig.mockReturnValue({ metadata: { name: "my-app", version: "1.0.0" }, spec: { language: "nodejs", impact: "low" } });
  mockDeploy.mockResolvedValue({ deploymentId: "dep-123", status: "pending" });
  mockGetStatus.mockResolvedValue({ status: "running", healthy: true, replicas: 3, updatedAt: "" });
});

function createTestProgram(): Command {
  const program = new Command();
  registerDeployCommand(program);
  return program;
}

describe("registerDeployCommand", () => {
  it("should register the deploy command", () => {
    const program = createTestProgram();
    const cmd = program.commands.find((c) => c.name() === "deploy");
    expect(cmd).toBeDefined();
    expect(cmd!.description()).toBe("Deploy application to an environment");
  });

  it("should require --env flag", () => {
    const cmd = createTestProgram().commands.find((c) => c.name() === "deploy")!;
    expect(cmd.options.find((o) => o.long === "--env")!.required).toBe(true);
  });

  it("should call deploy with correct arguments", async () => {
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    await createTestProgram().parseAsync(["node", "test", "deploy", "--env", "dev"]).catch(() => {});
    expect(mockDeploy).toHaveBeenCalledWith({ app: "my-app", image: "my-app:1.0.0", environment: "dev" });
    exitSpy.mockRestore();
  });

  it("should exit with error for invalid environment", async () => {
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    await createTestProgram().parseAsync(["node", "test", "deploy", "--env", "invalid"]).catch(() => {});
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });

  it("should exit with error when deployment fails", async () => {
    mockDeploy.mockRejectedValue(new Error("Gateway unreachable"));
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    await createTestProgram().parseAsync(["node", "test", "deploy", "--env", "dev"]).catch(() => {});
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });

  it("should handle config loading failure", async () => {
    mockGetProjectRoot.mockImplementation(() => { throw new Error("No forge.yaml found"); });
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    await createTestProgram().parseAsync(["node", "test", "deploy", "--env", "dev"]).catch(() => {});
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });
});
