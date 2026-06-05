import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockExecSync } = vi.hoisted(() => ({ mockExecSync: vi.fn() }));

vi.mock("node:child_process", () => ({ execSync: mockExecSync }));

import { execInPod, getPods, streamLogs } from "./kubernetes.js";

beforeEach(() => { vi.clearAllMocks(); });

describe("execInPod", () => {
  it("should run kubectl exec with correct arguments", async () => {
    mockExecSync.mockReturnValue(Buffer.from(""));
    await execInPod("default", "my-pod", ["ls", "-la"]);
    expect(mockExecSync).toHaveBeenCalledWith("kubectl exec -n default my-pod -- ls -la", { stdio: "inherit" });
  });

  it("should handle commands with multiple arguments", async () => {
    mockExecSync.mockReturnValue(Buffer.from(""));
    await execInPod("ns", "pod", ["sh", "-c", "echo hello"]);
    expect(mockExecSync).toHaveBeenCalledWith("kubectl exec -n ns pod -- sh -c echo hello", { stdio: "inherit" });
  });

  it("should throw on failure", async () => {
    mockExecSync.mockImplementationOnce(() => { throw new Error("pod not found"); });
    await expect(execInPod("default", "missing-pod", ["ls"])).rejects.toThrow("Failed to exec in pod missing-pod (ns: default): pod not found");
  });
});

describe("getPods", () => {
  it("should run kubectl get pods and return names", async () => {
    mockExecSync.mockReturnValue("pod-1 pod-2 pod-3");
    const pods = await getPods("default");
    expect(pods).toEqual(["pod-1", "pod-2", "pod-3"]);
  });

  it("should handle label selector", async () => {
    mockExecSync.mockReturnValue("pod-a");
    const pods = await getPods("default", "app=my-service");
    expect(pods).toEqual(["pod-a"]);
  });

  it("should filter empty strings from output", async () => {
    mockExecSync.mockReturnValue("pod-1   pod-2  ");
    expect(await getPods("default")).toEqual(["pod-1", "pod-2"]);
  });

  it("should return empty array when no pods", async () => {
    mockExecSync.mockReturnValue("");
    expect(await getPods("default")).toEqual([]);
  });

  it("should throw on failure", async () => {
    mockExecSync.mockImplementationOnce(() => { throw new Error("namespace not found"); });
    await expect(getPods("missing-ns")).rejects.toThrow("Failed to list pods in namespace missing-ns");
  });
});

describe("streamLogs", () => {
  it("should stream logs from the first matching pod", async () => {
    mockExecSync.mockReturnValueOnce("pod-1 pod-2").mockReturnValueOnce(Buffer.from(""));
    await streamLogs("default", "app=my-service");
    // The actual command filters empty strings so no trailing space
    expect(mockExecSync).toHaveBeenLastCalledWith("kubectl logs -n default pod-1", { stdio: "inherit" });
  });

  it("should include -f flag when follow is true", async () => {
    mockExecSync.mockReturnValueOnce("pod-1").mockReturnValueOnce(Buffer.from(""));
    await streamLogs("default", "app=my-service", true);
    expect(mockExecSync).toHaveBeenLastCalledWith("kubectl logs -n default pod-1 -f", { stdio: "inherit" });
  });

  it("should include --tail flag when provided", async () => {
    mockExecSync.mockReturnValueOnce("pod-1").mockReturnValueOnce(Buffer.from(""));
    await streamLogs("default", "app=my-service", false, 100);
    expect(mockExecSync).toHaveBeenLastCalledWith("kubectl logs -n default pod-1 --tail=100", { stdio: "inherit" });
  });

  it("should throw if no pods found", async () => {
    mockExecSync.mockReturnValue("");
    await expect(streamLogs("default", "app=nonexistent")).rejects.toThrow('No pods found in namespace default with selector "app=nonexistent"');
  });

  it("should throw on log retrieval failure", async () => {
    mockExecSync.mockReturnValueOnce("pod-1");
    mockExecSync.mockImplementationOnce(() => { throw new Error("log error"); });
    await expect(streamLogs("default", "app=my-service")).rejects.toThrow("Failed to stream logs from pod pod-1");
  });
});
