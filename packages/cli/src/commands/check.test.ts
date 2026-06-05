import { describe, it, expect, vi, beforeEach } from "vitest";
import { Command } from "commander";

const { mockAbacCheck, mockIsAuthenticated, mockGetClaims, mockCreateSpinner } = vi.hoisted(() => ({
  mockAbacCheck: vi.fn(),
  mockIsAuthenticated: vi.fn(),
  mockGetClaims: vi.fn(),
  mockCreateSpinner: vi.fn(() => ({ start: vi.fn(), succeed: vi.fn(), fail: vi.fn(), warn: vi.fn(), setText: vi.fn(), stop: vi.fn() })),
}));

vi.mock("../services/gateway-client.js", () => ({ getGatewayClient: vi.fn(() => ({ abacCheck: mockAbacCheck })) }));
vi.mock("../services/auth.js", () => ({ isAuthenticated: mockIsAuthenticated, getClaims: mockGetClaims }));
vi.mock("../services/spinner.js", () => ({ createSpinner: mockCreateSpinner }));

import { registerCheckCommand } from "./check.js";

beforeEach(() => {
  vi.clearAllMocks();
  mockIsAuthenticated.mockReturnValue(true);
  mockGetClaims.mockReturnValue({ sub: "user-1", email: "user@test.com", groups: ["developers"], clearance: "internal", department: "engineering", mfaVerified: false });
});

function createTestProgram(): Command {
  const program = new Command();
  registerCheckCommand(program);
  return program;
}

describe("registerCheckCommand", () => {
  it("should register the check command", () => {
    const program = createTestProgram();
    const cmd = program.commands.find((c) => c.name() === "check");
    expect(cmd).toBeDefined();
    expect(cmd!.description()).toBe("Check if an action is allowed by policy");
  });

  it("should call abacCheck with correct arguments when allowed", async () => {
    mockAbacCheck.mockResolvedValue({ allowed: true });
    await createTestProgram().parseAsync(["node", "test", "check", "--action", "deploy:production", "--target", "app:my-service"]);
    expect(mockAbacCheck).toHaveBeenCalledWith({ action: "deploy:production", resource: "app:my-service", attributes: expect.objectContaining({ sub: "user-1" }) });
  });

  it("should handle denied action with reason", async () => {
    mockAbacCheck.mockResolvedValue({ allowed: false, reason: "Clearance too low", missingAttributes: ["clearance=confidential"] });
    await createTestProgram().parseAsync(["node", "test", "check", "--action", "deploy:production", "--target", "app:my-service"]);
    expect(mockAbacCheck).toHaveBeenCalled();
  });

  it("should exit with error when not authenticated", async () => {
    mockIsAuthenticated.mockReturnValue(false);
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    await createTestProgram().parseAsync(["node", "test", "check", "--action", "deploy:production", "--target", "app:my-service"]).catch(() => {});
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });

  it("should exit with error on abac check failure", async () => {
    mockAbacCheck.mockRejectedValue(new Error("Policy service unavailable"));
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    await createTestProgram().parseAsync(["node", "test", "check", "--action", "deploy:production", "--target", "app:my-service"]).catch(() => {});
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });

  it("should require --action and --target flags", () => {
    const cmd = createTestProgram().commands.find((c) => c.name() === "check")!;
    expect(cmd.options.find((o) => o.long === "--action")!.required).toBe(true);
    expect(cmd.options.find((o) => o.long === "--target")!.required).toBe(true);
  });
});
