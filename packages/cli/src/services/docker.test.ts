import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockExecSync, mockCreateSpinner } = vi.hoisted(() => ({
  mockExecSync: vi.fn(),
  mockCreateSpinner: vi.fn(() => ({ start: vi.fn(), succeed: vi.fn(), fail: vi.fn(), warn: vi.fn(), setText: vi.fn() })),
}));

vi.mock("node:child_process", () => ({ execSync: mockExecSync }));
vi.mock("./spinner.js", () => ({ createSpinner: mockCreateSpinner }));

import { buildImage, tagImage, scanImage } from "./docker.js";

beforeEach(() => { vi.clearAllMocks(); });

describe("buildImage", () => {
  it("should run docker build with correct arguments", async () => {
    mockExecSync.mockReturnValueOnce(Buffer.from("")).mockReturnValueOnce("my-app:latest@sha256:abc123");
    const digest = await buildImage("/project", "my-app:latest");
    expect(digest).toBe("sha256:abc123");
    expect(mockExecSync).toHaveBeenNthCalledWith(1, "docker build -t my-app:latest -f /project/Dockerfile /project", { stdio: "pipe" });
  });

  it("should use custom Dockerfile path", async () => {
    mockExecSync.mockReturnValueOnce(Buffer.from("")).mockReturnValueOnce("my-app:latest@sha256:def456");
    await buildImage("/project", "my-app:latest", "/custom/Dockerfile.custom");
    expect(mockExecSync).toHaveBeenCalledWith("docker build -t my-app:latest -f /custom/Dockerfile.custom /project", { stdio: "pipe" });
  });

  it("should return 'unknown' when no digest found", async () => {
    mockExecSync.mockReturnValueOnce(Buffer.from("")).mockReturnValueOnce("my-app:latest");
    expect(await buildImage("/project", "my-app:latest")).toBe("unknown");
  });

  it("should throw on build failure", async () => {
    mockExecSync.mockImplementationOnce(() => { throw new Error("docker build failed"); });
    await expect(buildImage("/project", "my-app:latest")).rejects.toThrow("Docker build failed");
  });

  it("should trim whitespace from inspect output", async () => {
    mockExecSync.mockReturnValueOnce(Buffer.from("")).mockReturnValueOnce("  my-app@sha256:trimmed  ");
    expect(await buildImage("/project", "my-app:latest")).toBe("sha256:trimmed");
  });
});

describe("tagImage", () => {
  it("should run docker tag with correct arguments", async () => {
    mockExecSync.mockReturnValue(Buffer.from(""));
    await tagImage("my-app:latest", "registry/forge/my-app:1.0");
    expect(mockExecSync).toHaveBeenCalledWith("docker tag my-app:latest registry/forge/my-app:1.0", { stdio: "pipe" });
  });

  it("should throw on tagging failure", async () => {
    mockExecSync.mockImplementationOnce(() => { throw new Error("tagging error"); });
    await expect(tagImage("src:tag", "dest:tag")).rejects.toThrow("Failed to tag image");
  });
});

describe("scanImage", () => {
  it("should run trivy scan and parse results", async () => {
    mockExecSync.mockReturnValue(JSON.stringify({ Results: [{ Vulnerabilities: [{ Severity: "CRITICAL" }, { Severity: "HIGH" }, { Severity: "HIGH" }, { Severity: "MEDIUM" }, { Severity: "LOW" }] }] }));
    const result = await scanImage("my-app:latest");
    expect(result).toEqual({ critical: 1, high: 2, medium: 1, low: 1, summary: "Found 1 critical, 2 high, 1 medium, 1 low" });
  });

  it("should handle multiple result groups", async () => {
    mockExecSync.mockReturnValue(JSON.stringify({ Results: [{ Vulnerabilities: [{ Severity: "CRITICAL" }] }, { Vulnerabilities: [{ Severity: "HIGH" }, { Severity: "MEDIUM" }] }] }));
    const result = await scanImage("my-app:latest");
    expect(result.critical).toBe(1);
    expect(result.high).toBe(1);
    expect(result.medium).toBe(1);
  });

  it("should handle empty results", async () => {
    mockExecSync.mockReturnValue(JSON.stringify({ Results: [] }));
    const result = await scanImage("my-app:latest");
    expect(result.summary).toBe("Found 0 critical, 0 high, 0 medium, 0 low");
  });

  it("should not throw on trivy failure", async () => {
    mockExecSync.mockImplementationOnce(() => { throw new Error("trivy not found"); });
    const result = await scanImage("my-app:latest");
    expect(result.summary).toBe("Scan skipped");
  });

  it("should handle JSON parse error gracefully", async () => {
    mockExecSync.mockReturnValue("not valid json");
    const result = await scanImage("my-app:latest");
    expect(result.summary).toBe("Scan skipped");
  });
});
