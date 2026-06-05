import { describe, it, expect, vi, beforeEach } from "vitest";
import { Command } from "commander";

const { mockRequestAccess, mockListAccessRequests, mockApproveAccessRequest, mockIsAuthenticated, mockCreateSpinner } = vi.hoisted(() => ({
  mockRequestAccess: vi.fn(),
  mockListAccessRequests: vi.fn(),
  mockApproveAccessRequest: vi.fn(),
  mockIsAuthenticated: vi.fn(),
  mockCreateSpinner: vi.fn(() => ({ start: vi.fn(), succeed: vi.fn(), fail: vi.fn(), warn: vi.fn(), setText: vi.fn(), stop: vi.fn() })),
}));

vi.mock("../services/gateway-client.js", () => ({
  getGatewayClient: vi.fn(() => ({ requestAccess: mockRequestAccess, listAccessRequests: mockListAccessRequests, approveAccessRequest: mockApproveAccessRequest })),
}));
vi.mock("../services/auth.js", () => ({ isAuthenticated: mockIsAuthenticated }));
vi.mock("../services/spinner.js", () => ({ createSpinner: mockCreateSpinner }));

import { registerAccessCommand } from "./access.js";

beforeEach(() => {
  vi.clearAllMocks();
  mockIsAuthenticated.mockReturnValue(true);
});

function createTestProgram(): Command {
  const program = new Command();
  registerAccessCommand(program);
  return program;
}

describe("registerAccessCommand", () => {
  it("should register the access command group", () => {
    const program = createTestProgram();
    const cmd = program.commands.find((c) => c.name() === "access");
    expect(cmd).toBeDefined();
    expect(cmd!.description()).toBe("Manage access requests");
  });

  describe("request subcommand", () => {
    it("should register the request subcommand", () => {
      const cmd = createTestProgram().commands.find((c) => c.name() === "access")!;
      expect(cmd.commands.find((c) => c.name() === "request")).toBeDefined();
    });

    it("should call requestAccess with correct parameters", async () => {
      mockRequestAccess.mockResolvedValue({ id: "ar-1", namespace: "prod", duration: "4h", reason: "incident response", status: "pending", userId: "user", requestedAt: "2024-01-01T00:00:00Z" });
      await createTestProgram().parseAsync(["node", "test", "access", "request", "--namespace", "prod", "--duration", "4h", "--reason", "incident response"]);
      expect(mockRequestAccess).toHaveBeenCalledWith("prod", "4h", "incident response");
    });

    it("should exit with error when not authenticated", async () => {
      mockIsAuthenticated.mockReturnValue(false);
      const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
      await createTestProgram().parseAsync(["node", "test", "access", "request", "--namespace", "prod", "--duration", "4h", "--reason", "test"]).catch(() => {});
      expect(exitSpy).toHaveBeenCalledWith(1);
      exitSpy.mockRestore();
    });

    it("should exit with error when request fails", async () => {
      mockRequestAccess.mockRejectedValue(new Error("API error"));
      const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
      await createTestProgram().parseAsync(["node", "test", "access", "request", "--namespace", "prod", "--duration", "4h", "--reason", "test"]).catch(() => {});
      expect(exitSpy).toHaveBeenCalledWith(1);
      exitSpy.mockRestore();
    });
  });

  describe("list subcommand", () => {
    it("should register the list subcommand", () => {
      const cmd = createTestProgram().commands.find((c) => c.name() === "access")!;
      expect(cmd.commands.find((c) => c.name() === "list")).toBeDefined();
    });

    it("should call listAccessRequests without pending filter", async () => {
      mockListAccessRequests.mockResolvedValue([]);
      await createTestProgram().parseAsync(["node", "test", "access", "list"]);
      expect(mockListAccessRequests).toHaveBeenCalledWith(undefined);
    });

    it("should call listAccessRequests with pending filter", async () => {
      mockListAccessRequests.mockResolvedValue([]);
      await createTestProgram().parseAsync(["node", "test", "access", "list", "--pending"]);
      expect(mockListAccessRequests).toHaveBeenCalledWith(true);
    });

    it("should exit with error on failure", async () => {
      mockListAccessRequests.mockRejectedValue(new Error("List failed"));
      const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
      await createTestProgram().parseAsync(["node", "test", "access", "list"]).catch(() => {});
      expect(exitSpy).toHaveBeenCalledWith(1);
      exitSpy.mockRestore();
    });
  });

  describe("approve subcommand", () => {
    it("should register the approve subcommand", () => {
      const cmd = createTestProgram().commands.find((c) => c.name() === "access")!;
      expect(cmd.commands.find((c) => c.name() === "approve")).toBeDefined();
    });

    it("should call approveAccessRequest with the request ID", async () => {
      mockApproveAccessRequest.mockResolvedValue({ id: "ar-1", namespace: "prod", duration: "4h", reason: "test", status: "approved", userId: "user", requestedAt: "", approvedBy: "admin", approvedAt: "", expiresAt: "" });
      await createTestProgram().parseAsync(["node", "test", "access", "approve", "--request", "ar-1"]);
      expect(mockApproveAccessRequest).toHaveBeenCalledWith("ar-1");
    });

    it("should exit with error when not authenticated", async () => {
      mockIsAuthenticated.mockReturnValue(false);
      const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
      await createTestProgram().parseAsync(["node", "test", "access", "approve", "--request", "ar-1"]).catch(() => {});
      expect(exitSpy).toHaveBeenCalledWith(1);
      exitSpy.mockRestore();
    });

    it("should exit with error when approval fails", async () => {
      mockApproveAccessRequest.mockRejectedValue(new Error("Approval failed"));
      const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
      await createTestProgram().parseAsync(["node", "test", "access", "approve", "--request", "ar-1"]).catch(() => {});
      expect(exitSpy).toHaveBeenCalledWith(1);
      exitSpy.mockRestore();
    });
  });
});
