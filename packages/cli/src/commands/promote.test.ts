import { describe, it, expect, vi, beforeEach } from "vitest";
import { Command } from "commander";

const { mockLoadForgeConfig, mockGetProjectRoot, mockTriggerPromotion, mockIsAuthenticated, mockGetClaims, mockCreateSpinner } = vi.hoisted(() => ({
  mockLoadForgeConfig: vi.fn(),
  mockGetProjectRoot: vi.fn(),
  mockTriggerPromotion: vi.fn(),
  mockIsAuthenticated: vi.fn(),
  mockGetClaims: vi.fn(),
  mockCreateSpinner: vi.fn(() => ({ start: vi.fn(), succeed: vi.fn(), fail: vi.fn(), warn: vi.fn(), setText: vi.fn(), stop: vi.fn() })),
}));

vi.mock("../services/config.js", () => ({ loadForgeConfig: mockLoadForgeConfig, getProjectRoot: mockGetProjectRoot }));
vi.mock("../services/gateway-client.js", () => ({ getGatewayClient: vi.fn(() => ({ triggerPromotion: mockTriggerPromotion })) }));
vi.mock("../services/spinner.js", () => ({ createSpinner: mockCreateSpinner }));
vi.mock("../services/auth.js", () => ({ isAuthenticated: mockIsAuthenticated, getClaims: mockGetClaims }));

import { registerPromoteCommand } from "./promote.js";

beforeEach(() => {
  vi.clearAllMocks();
  mockGetProjectRoot.mockReturnValue("/project");
  mockLoadForgeConfig.mockReturnValue({ metadata: { name: "my-app", version: "1.0.0" }, spec: { language: "nodejs", environment: "dev" } });
  mockIsAuthenticated.mockReturnValue(true);
  mockGetClaims.mockReturnValue({ sub: "user-1", email: "user@test.com", groups: ["developers"], clearance: "internal", department: "engineering", mfaVerified: true });
});

function createTestProgram(): Command {
  const program = new Command();
  registerPromoteCommand(program);
  return program;
}

describe("registerPromoteCommand", () => {
  it("should register the promote command", () => {
    const program = createTestProgram();
    const cmd = program.commands.find((c) => c.name() === "promote");
    expect(cmd).toBeDefined();
    expect(cmd!.description()).toBe("Promote application to a higher environment");
  });

  it("should require --to flag", () => {
    const cmd = createTestProgram().commands.find((c) => c.name() === "promote")!;
    expect(cmd.options.find((o) => o.long === "--to")!.required).toBe(true);
  });

  it("should call triggerPromotion for staging", async () => {
    mockTriggerPromotion.mockResolvedValue({ deploymentId: "promo-1", status: "pending" });
    await createTestProgram().parseAsync(["node", "test", "promote", "--to", "staging"]).catch(() => {});
    expect(mockTriggerPromotion).toHaveBeenCalledWith(expect.objectContaining({ appName: "my-app", from: "dev", to: "staging" }));
  });

  it("should exit with error when targeting 'dev'", async () => {
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    await createTestProgram().parseAsync(["node", "test", "promote", "--to", "dev"]).catch(() => {});
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });

  it("should exit with error when target is not higher than current", async () => {
    mockLoadForgeConfig.mockReturnValue({ metadata: { name: "my-app", version: "1.0.0" }, spec: { language: "nodejs", environment: "production" } });
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    await createTestProgram().parseAsync(["node", "test", "promote", "--to", "staging"]).catch(() => {});
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });

  it("should exit with error for invalid target", async () => {
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    await createTestProgram().parseAsync(["node", "test", "promote", "--to", "invalid"]).catch(() => {});
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });

  it("should accept --reason flag", async () => {
    mockTriggerPromotion.mockResolvedValue({ deploymentId: "promo-1", status: "pending" });
    await createTestProgram().parseAsync(["node", "test", "promote", "--to", "staging", "--reason", "Ready for QA"]).catch(() => {});
    expect(mockTriggerPromotion).toHaveBeenCalledWith(expect.objectContaining({ reason: "Ready for QA" }));
  });

  it("should exit with error on promotion failure", async () => {
    mockTriggerPromotion.mockRejectedValue(new Error("Promotion failed"));
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    await createTestProgram().parseAsync(["node", "test", "promote", "--to", "staging"]).catch(() => {});
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });
});
