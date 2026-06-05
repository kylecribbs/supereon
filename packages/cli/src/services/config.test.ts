import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockReadFileSync, mockWriteFileSync, mockFindUp, mockParseYaml, mockStringifyYaml, mockValidateForgeConfig } = vi.hoisted(() => ({
  mockReadFileSync: vi.fn(),
  mockWriteFileSync: vi.fn(),
  mockFindUp: vi.fn(),
  mockParseYaml: vi.fn(),
  mockStringifyYaml: vi.fn(),
  mockValidateForgeConfig: vi.fn(),
}));

vi.mock("node:fs", () => ({
  readFileSync: mockReadFileSync,
  writeFileSync: mockWriteFileSync,
}));

vi.mock("yaml", () => ({
  parse: mockParseYaml,
  stringify: mockStringifyYaml,
}));

vi.mock("../utils/find-up.js", () => ({
  findUp: mockFindUp,
}));

vi.mock("@forge/shared", () => ({
  validateForgeConfig: mockValidateForgeConfig,
}));

import { loadForgeConfig, saveForgeConfig, findForgeConfig, getProjectRoot, ForgeConfigError } from "./config.js";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("loadForgeConfig", () => {
  it("should load and return a valid config", () => {
    mockFindUp.mockReturnValue("/project/forge.yaml");
    mockReadFileSync.mockReturnValue("apiVersion: forge.sh/v1\nkind: App\n");
    mockValidateForgeConfig.mockReturnValue({ valid: true, errors: [], warnings: [] });
    const parsed = { apiVersion: "forge.sh/v1", kind: "App", metadata: { name: "my-app", version: "1.0.0" }, spec: { language: "nodejs", framework: "express", impact: "low", environment: "dev", dependencies: [], data: [], secrets: [], resources: { cpu: "1", memory: "2Gi" }, networking: { ingress: true }, models: [] } };
    mockParseYaml.mockReturnValue(parsed);

    const result = loadForgeConfig("/project");
    expect(result).toEqual(parsed);
    expect(mockFindUp).toHaveBeenCalledWith("forge.yaml", "/project");
    expect(mockReadFileSync).toHaveBeenCalledWith("/project/forge.yaml", "utf-8");
  });

  it("should throw ForgeConfigError when no forge.yaml found", () => {
    mockFindUp.mockReturnValue(null);
    expect(() => loadForgeConfig("/project")).toThrow(ForgeConfigError);
    expect(() => loadForgeConfig("/project")).toThrow("No forge.yaml found");
  });

  it("should throw ForgeConfigError when validation fails", () => {
    mockFindUp.mockReturnValue("/project/forge.yaml");
    mockReadFileSync.mockReturnValue("invalid: yaml");
    mockParseYaml.mockReturnValue({ invalid: true });
    mockValidateForgeConfig.mockReturnValue({ valid: false, errors: [{ path: "apiVersion", message: "apiVersion is required", code: "MISSING_FIELD" }], warnings: [] });

    expect(() => loadForgeConfig("/project")).toThrow(ForgeConfigError);
    expect(() => loadForgeConfig("/project")).toThrow("forge.yaml validation failed");
  });

  it("should throw when YAML parsing fails", () => {
    mockFindUp.mockReturnValue("/project/forge.yaml");
    mockReadFileSync.mockReturnValue("invalid: yaml: : :");
    mockParseYaml.mockImplementation(() => { throw new Error("YAML parse error"); });
    expect(() => loadForgeConfig("/project")).toThrow();
  });

  it("should propagate validation errors in the error message", () => {
    mockFindUp.mockReturnValue("/project/forge.yaml");
    mockReadFileSync.mockReturnValue("some content");
    mockParseYaml.mockReturnValue({});
    mockValidateForgeConfig.mockReturnValue({ valid: false, errors: [
      { path: "apiVersion", message: "apiVersion is required", code: "MISSING_FIELD" },
      { path: "kind", message: "kind is required", code: "MISSING_FIELD" },
    ], warnings: [] });

    try {
      loadForgeConfig("/project");
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ForgeConfigError);
      expect((err as ForgeConfigError).message).toContain("[MISSING_FIELD] apiVersion");
      expect((err as ForgeConfigError).message).toContain("[MISSING_FIELD] kind");
    }
  });
});

describe("saveForgeConfig", () => {
  it("should write valid YAML to the correct path", () => {
    const cwdSpy = vi.spyOn(process, "cwd").mockReturnValue("/project");
    mockStringifyYaml.mockReturnValue("apiVersion: forge.sh/v1\nkind: App\n");
    saveForgeConfig({ apiVersion: "forge.sh/v1", kind: "App", metadata: { name: "my-app", version: "1.0.0" }, spec: { language: "nodejs", framework: "express", impact: "low", environment: "dev", dependencies: [], data: [], secrets: [], resources: { cpu: "1", memory: "2Gi" }, networking: { ingress: true }, models: [] } });
    expect(mockStringifyYaml).toHaveBeenCalled();
    expect(mockWriteFileSync).toHaveBeenCalledWith("/project/forge.yaml", "apiVersion: forge.sh/v1\nkind: App\n", "utf-8");
    cwdSpy.mockRestore();
  });

  it("should write to the specified directory", () => {
    mockStringifyYaml.mockReturnValue("apiVersion: forge.sh/v1\n");
    saveForgeConfig({ apiVersion: "forge.sh/v1", kind: "App", metadata: { name: "test", version: "1.0.0" }, spec: { language: "nodejs", framework: "express", impact: "low", environment: "dev", dependencies: [], data: [], secrets: [], resources: { cpu: "1", memory: "2Gi" }, networking: { ingress: true }, models: [] } }, "/custom/path");
    expect(mockWriteFileSync).toHaveBeenCalledWith("/custom/path/forge.yaml", expect.any(String), "utf-8");
  });
});

describe("findForgeConfig", () => {
  it("should call findUp with forge.yaml", () => {
    mockFindUp.mockReturnValue("/project/forge.yaml");
    expect(findForgeConfig("/project")).toBe("/project/forge.yaml");
    expect(mockFindUp).toHaveBeenCalledWith("forge.yaml", "/project");
  });

  it("should use cwd when no dir provided", () => {
    const cwdSpy = vi.spyOn(process, "cwd").mockReturnValue("/cwd");
    mockFindUp.mockReturnValue("/cwd/forge.yaml");
    expect(findForgeConfig()).toBe("/cwd/forge.yaml");
    expect(mockFindUp).toHaveBeenCalledWith("forge.yaml", "/cwd");
    cwdSpy.mockRestore();
  });

  it("should return null when no config found", () => {
    mockFindUp.mockReturnValue(null);
    expect(findForgeConfig("/empty")).toBeNull();
  });
});

describe("getProjectRoot", () => {
  it("should return the directory containing forge.yaml", () => {
    mockFindUp.mockReturnValue("/project/forge.yaml");
    expect(getProjectRoot("/project")).toBe("/project");
  });

  it("should throw when no forge.yaml found", () => {
    mockFindUp.mockReturnValue(null);
    expect(() => getProjectRoot("/empty")).toThrow(ForgeConfigError);
  });
});
