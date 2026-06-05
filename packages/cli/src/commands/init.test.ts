import { describe, it, expect, vi, beforeEach } from "vitest";
import { Command } from "commander";

const { mockGenerateProject, mockGetDnsNameError, mockInquirer } = vi.hoisted(() => ({
  mockGenerateProject: vi.fn(),
  mockGetDnsNameError: vi.fn(),
  mockInquirer: { prompt: vi.fn() },
}));

vi.mock("../services/template.js", () => ({ generateProject: mockGenerateProject }));
vi.mock("../utils/validate-name.js", () => ({ getDnsNameError: mockGetDnsNameError }));
vi.mock("inquirer", () => ({ default: mockInquirer, prompt: mockInquirer.prompt }));

import { registerInitCommand } from "./init.js";

beforeEach(() => {
  vi.clearAllMocks();
});

function createTestProgram(): Command {
  const program = new Command();
  registerInitCommand(program);
  return program;
}

describe("registerInitCommand", () => {
  it("should register the init command", () => {
    const program = createTestProgram();
    const cmd = program.commands.find((c) => c.name() === "init");
    expect(cmd).toBeDefined();
    expect(cmd!.description()).toBe("Create a new Forge project");
  });

  it("should accept --lang flag", async () => {
    mockGetDnsNameError.mockReturnValue(null);
    mockInquirer.prompt.mockResolvedValue({});
    mockGenerateProject.mockResolvedValue(undefined);

    const program = createTestProgram();
    await program.parseAsync(["node", "test", "init", "my-app", "--lang", "nodejs"]);
    expect(mockGenerateProject).toHaveBeenCalledWith("my-app", "nodejs", "generic", "low");
  });

  it("should accept --framework flag", async () => {
    mockGetDnsNameError.mockReturnValue(null);
    mockInquirer.prompt.mockResolvedValue({});
    mockGenerateProject.mockResolvedValue(undefined);

    const program = createTestProgram();
    await program.parseAsync(["node", "test", "init", "my-app", "--framework", "fastify"]);
    expect(mockGenerateProject).toHaveBeenCalledWith("my-app", "nodejs", "fastify", "low");
  });

  it("should accept --impact flag", async () => {
    mockGetDnsNameError.mockReturnValue(null);
    mockInquirer.prompt.mockResolvedValue({});
    mockGenerateProject.mockResolvedValue(undefined);

    const program = createTestProgram();
    await program.parseAsync(["node", "test", "init", "my-app", "--impact", "high"]);
    expect(mockGenerateProject).toHaveBeenCalledWith("my-app", "nodejs", "generic", "high");
  });

  it("should accept all flags together", async () => {
    mockGetDnsNameError.mockReturnValue(null);
    mockGenerateProject.mockResolvedValue(undefined);

    const program = createTestProgram();
    await program.parseAsync(["node", "test", "init", "my-app", "--lang", "python", "--framework", "fastapi", "--impact", "moderate"]);
    expect(mockGenerateProject).toHaveBeenCalledWith("my-app", "python", "fastapi", "moderate");
  });

  it("should exit with error when name is invalid", async () => {
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    mockGetDnsNameError.mockReturnValue("Name must start with a lowercase letter");

    const program = createTestProgram();
    // Need to handle the fact that code continues after mocked exit
    // Mock inquirer to reject so the parse doesn't hang
    mockInquirer.prompt.mockRejectedValue(new Error("inquirer not reached"));
    try {
      await program.parseAsync(["node", "test", "init", "MyApp"]);
    } catch {
      // Expected - either process.exit or inquirer rejection
    }

    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(mockGenerateProject).not.toHaveBeenCalled();
    exitSpy.mockRestore();
  });

  it("should handle project generation failure", async () => {
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((_code?: number) => undefined) as any);
    mockGetDnsNameError.mockReturnValue(null);
    mockGenerateProject.mockRejectedValue(new Error("Generation failed"));

    const program = createTestProgram();
    await program.parseAsync(["node", "test", "init", "my-app", "--lang", "nodejs", "--framework", "express", "--impact", "low"]).catch(() => {});

    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });
});
