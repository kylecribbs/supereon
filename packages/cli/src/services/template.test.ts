import { describe, it, expect, vi, beforeEach } from "vitest";

// Auto-mock node builtins
vi.mock("node:fs");
vi.mock("node:child_process");
vi.mock("node:path", () => ({
  join: (...args: string[]) => args.join("/"),
  dirname: vi.fn(() => "/cli/src/services"),
}));
vi.mock("node:url", () => ({
  fileURLToPath: vi.fn(() => "/cli/src/services/template.ts"),
}));

vi.mock("handlebars", () => ({
  default: {
    compile: vi.fn(),
  },
  compile: vi.fn(),
}));

vi.mock("./spinner.js", () => ({
  createSpinner: vi.fn(() => ({
    start: vi.fn(),
    succeed: vi.fn(),
    fail: vi.fn(),
    warn: vi.fn(),
    setText: vi.fn(),
  })),
}));

import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import Handlebars from "handlebars";
import { generateProject } from "./template.js";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("generateProject", () => {
  beforeEach(() => {
    vi.spyOn(process, "cwd").mockReturnValue("/project");
  });

  it("should generate a Node.js project with correct files", async () => {
    vi.mocked(readFileSync).mockReturnValue("{{name}}");
    vi.mocked(Handlebars.compile).mockReturnValue(((ctx: any) => `${ctx.name}-${ctx.language}-${ctx.framework}-${ctx.impact}`) as any);

    await generateProject("my-app", "nodejs", "express", "low");

    expect(vi.mocked(mkdirSync)).toHaveBeenCalledWith("/project/my-app", { recursive: true });
    expect(vi.mocked(mkdirSync)).toHaveBeenCalledWith("/project/my-app/src", { recursive: true });
    expect(vi.mocked(mkdirSync)).toHaveBeenCalledWith("/project/my-app/manifests", { recursive: true });
    expect(vi.mocked(writeFileSync)).toHaveBeenCalledWith("/project/my-app/forge.yaml", expect.any(String), "utf-8");
    expect(vi.mocked(writeFileSync)).toHaveBeenCalledWith("/project/my-app/Dockerfile", expect.any(String), "utf-8");
    expect(vi.mocked(writeFileSync)).toHaveBeenCalledWith("/project/my-app/package.json", expect.any(String), "utf-8");
    expect(vi.mocked(writeFileSync)).toHaveBeenCalledWith("/project/my-app/src/main.ts", expect.any(String), "utf-8");
    expect(vi.mocked(execSync)).toHaveBeenCalledWith("git init", { cwd: "/project/my-app", stdio: "pipe" });
    expect(vi.mocked(execSync)).toHaveBeenCalledWith("git add -A", { cwd: "/project/my-app", stdio: "pipe" });
  });

  it("should generate a Python project with correct files", async () => {
    vi.mocked(readFileSync).mockReturnValue("{{name}}");
    vi.mocked(Handlebars.compile).mockReturnValue(((ctx: any) => ctx.name) as any);

    await generateProject("py-app", "python", "fastapi", "moderate");

    expect(vi.mocked(writeFileSync)).toHaveBeenCalledWith("/project/py-app/forge.yaml", expect.any(String), "utf-8");
    expect(vi.mocked(writeFileSync)).toHaveBeenCalledWith("/project/py-app/Dockerfile", expect.any(String), "utf-8");
    expect(vi.mocked(writeFileSync)).toHaveBeenCalledWith("/project/py-app/requirements.txt", expect.any(String), "utf-8");
    expect(vi.mocked(writeFileSync)).toHaveBeenCalledWith("/project/py-app/src/main.py", expect.any(String), "utf-8");
  });

  it("should render templates with correct context", async () => {
    vi.mocked(readFileSync).mockReturnValue("{{name}}-{{version}}-{{language}}-{{framework}}-{{impact}}");
    vi.mocked(Handlebars.compile).mockImplementation((src: string) => {
      return ((ctx: any) => `${ctx.name}-${ctx.version}-${ctx.language}-${ctx.framework}-${ctx.impact}`) as any;
    });

    await generateProject("my-app", "nodejs", "express", "high");

    const writeCall = vi.mocked(writeFileSync).mock.calls.find(
      (call) => (call[0] as string).endsWith("forge.yaml"),
    );
    expect(writeCall).toBeDefined();
    expect(writeCall![1]).toBe("my-app-0.1.0-nodejs-express-high");
  });

  it("should not create directories that already exist", async () => {
    vi.mocked(existsSync).mockReturnValue(true);
    vi.mocked(readFileSync).mockReturnValue("{{name}}");
    vi.mocked(Handlebars.compile).mockReturnValue(((ctx: any) => ctx.name) as any);

    await generateProject("my-app", "nodejs", "express", "low");

    const mkdirCalls = vi.mocked(mkdirSync).mock.calls.filter(
      (call) => typeof call[0] === "string" && (call[0] as string).includes("my-app"),
    );
    expect(mkdirCalls.length).toBe(0);
  });

  it("should handle git init failure gracefully", async () => {
    vi.mocked(readFileSync).mockReturnValue("{{name}}");
    vi.mocked(Handlebars.compile).mockReturnValue(((ctx: any) => ctx.name) as any);
    vi.mocked(execSync).mockImplementationOnce(() => { throw new Error("git not available"); });

    await generateProject("my-app", "nodejs", "express", "low");
    expect(vi.mocked(execSync)).not.toHaveBeenCalledWith(expect.stringContaining("git commit"), expect.anything());
  });

  it("should handle git commit failure gracefully", async () => {
    vi.mocked(readFileSync).mockReturnValue("{{name}}");
    vi.mocked(Handlebars.compile).mockReturnValue(((ctx: any) => ctx.name) as any);
    vi.mocked(execSync)
      .mockReturnValueOnce(Buffer.from(""))
      .mockReturnValueOnce(Buffer.from(""))
      .mockImplementationOnce(() => { throw new Error("commit failed"); });

    await generateProject("my-app", "nodejs", "express", "low");
  });

  it("should throw when project generation fails", async () => {
    vi.mocked(readFileSync).mockImplementation(() => { throw new Error("template not found"); });
    await expect(generateProject("my-app", "nodejs", "express", "low")).rejects.toThrow("Failed to generate project");
  });

  it("should not generate files for Go (unsupported language)", async () => {
    vi.mocked(readFileSync).mockReturnValue("content");
    vi.mocked(Handlebars.compile).mockReturnValue(((ctx: any) => "content") as any);

    await generateProject("my-app", "go", "gin", "low");
    const forgeCalls = vi.mocked(writeFileSync).mock.calls.filter(c => (c[0] as string).endsWith("forge.yaml"));
    expect(forgeCalls.length).toBe(0);
  });

  it("should read templates from the templates directory", async () => {
    vi.mocked(readFileSync).mockReturnValue("template content");
    vi.mocked(Handlebars.compile).mockReturnValue(((ctx: any) => "content") as any);

    await generateProject("my-app", "nodejs", "express", "low");

    expect(vi.mocked(readFileSync)).toHaveBeenCalledWith("/cli/src/services/../templates/nodejs/forge.yaml.hbs", "utf-8");
    expect(vi.mocked(readFileSync)).toHaveBeenCalledWith("/cli/src/services/../templates/nodejs/Dockerfile.hbs", "utf-8");
    expect(vi.mocked(readFileSync)).toHaveBeenCalledWith("/cli/src/services/../templates/nodejs/package.json.hbs", "utf-8");
    expect(vi.mocked(readFileSync)).toHaveBeenCalledWith("/cli/src/services/../templates/nodejs/src/main.ts.hbs", "utf-8");
  });
});
