import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("node:fs", () => ({
  existsSync: vi.fn(),
}));

import { existsSync } from "node:fs";
import { findUp } from "./find-up.js";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("findUp", () => {
  it("should return the full path when file exists in the given directory", () => {
    vi.mocked(existsSync).mockImplementation((p) => {
      return p === "/some/dir/forge.yaml";
    });
    const result = findUp("forge.yaml", "/some/dir");
    expect(result).toBe("/some/dir/forge.yaml");
    expect(existsSync).toHaveBeenCalledWith("/some/dir/forge.yaml");
  });

  it("should walk up the directory tree when file is not in the start dir", () => {
    let callCount = 0;
    vi.mocked(existsSync).mockImplementation((p: string) => {
      callCount++;
      if (p === "/some/dir/forge.yaml") return false;
      if (p === "/some/forge.yaml") return true;
      return false;
    });
    const result = findUp("forge.yaml", "/some/dir");
    expect(result).toBe("/some/forge.yaml");
    expect(callCount).toBeGreaterThanOrEqual(2);
  });

  it("should return null when file is not found up to root", () => {
    vi.mocked(existsSync).mockReturnValue(false);
    const result = findUp("forge.yaml", "/some/dir");
    expect(result).toBeNull();
  });

  it("should use process.cwd() when no dir is given", () => {
    const cwdSpy = vi.spyOn(process, "cwd").mockReturnValue("/cwd");
    vi.mocked(existsSync).mockImplementation((p) => {
      return p === "/cwd/forge.yaml";
    });
    const result = findUp("forge.yaml");
    expect(result).toBe("/cwd/forge.yaml");
    cwdSpy.mockRestore();
  });

  it("should walk up to root but not find when file does not exist", () => {
    vi.mocked(existsSync).mockImplementation((p: string) => {
      return p === "/forge.yaml";
    });
    // Starting from /some/nested/path, walks up to /some/nested, /some, /, and finds /forge.yaml
    const result = findUp("forge.yaml", "/some/nested/path");
    // It WILL find it because it walks to root and /forge.yaml exists
    expect(result).toBe("/forge.yaml");
  });

  it("should handle absolute directory paths that start with separator", () => {
    vi.mocked(existsSync).mockImplementation((p) => {
      return p === "/opt/app/forge.yaml";
    });
    const result = findUp("forge.yaml", "/opt/app");
    expect(result).toBe("/opt/app/forge.yaml");
  });

  it("should handle relative directory paths correctly", () => {
    const cwdSpy = vi.spyOn(process, "cwd").mockReturnValue("/project");
    vi.mocked(existsSync).mockImplementation((p) => {
      return p === "/project/subdir/forge.yaml";
    });
    const result = findUp("forge.yaml", "subdir");
    expect(result).toBe("/project/subdir/forge.yaml");
    cwdSpy.mockRestore();
  });

  it("should terminate at filesystem root and not loop infinitely", () => {
    vi.mocked(existsSync).mockReturnValue(false);
    const result = findUp("missing.txt", "/");
    expect(result).toBeNull();
  });

  it("should find configs in deeply nested project structures", () => {
    let depth = 0;
    vi.mocked(existsSync).mockImplementation((p: string) => {
      depth++;
      if (p === "/a/b/c/d/e/forge.yaml") return false;
      if (p === "/a/b/c/d/forge.yaml") return false;
      if (p === "/a/b/c/forge.yaml") return true;
      return false;
    });
    const result = findUp("forge.yaml", "/a/b/c/d/e");
    expect(result).toBe("/a/b/c/forge.yaml");
  });
});
