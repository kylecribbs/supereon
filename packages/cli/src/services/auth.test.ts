import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockExistsSync, mockReadFileSync, mockWriteFileSync, mockMkdirSync, mockExecSync, mockCreateServer, mockFetch, mockCreateSpinner } = vi.hoisted(() => ({
  mockExistsSync: vi.fn(),
  mockReadFileSync: vi.fn(),
  mockWriteFileSync: vi.fn(),
  mockMkdirSync: vi.fn(),
  mockExecSync: vi.fn(),
  mockCreateServer: vi.fn(),
  mockFetch: vi.fn(),
  mockCreateSpinner: vi.fn(() => ({ start: vi.fn(), succeed: vi.fn(), fail: vi.fn(), warn: vi.fn(), setText: vi.fn() })),
}));

vi.stubGlobal("fetch", mockFetch);
vi.mock("node:fs", () => ({ existsSync: mockExistsSync, readFileSync: mockReadFileSync, writeFileSync: mockWriteFileSync, mkdirSync: mockMkdirSync }));
vi.mock("node:child_process", () => ({ execSync: mockExecSync }));
vi.mock("node:http", () => ({ createServer: mockCreateServer }));
vi.mock("./spinner.js", () => ({ createSpinner: mockCreateSpinner }));

import { login, getToken, isAuthenticated, getClaims } from "./auth.js";

beforeEach(() => { vi.clearAllMocks(); });

describe("getToken", () => {
  it("should return null when no token file exists", () => {
    mockExistsSync.mockReturnValue(false);
    expect(getToken()).toBeNull();
  });

  it("should return null on file read error", () => {
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation(() => { throw new Error("read error"); });
    expect(getToken()).toBeNull();
  });

  it("should return null when token is expired", () => {
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockReturnValue(JSON.stringify({ accessToken: "expired-token", expiresAt: Date.now() - 10000 }));
    expect(getToken()).toBeNull();
  });

  it("should return valid token when not expired", () => {
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockReturnValue(JSON.stringify({ accessToken: "valid-token", expiresAt: Date.now() + 100000 }));
    expect(getToken()).toBe("valid-token");
  });

  it("should handle invalid JSON gracefully", () => {
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockReturnValue("not-json");
    expect(getToken()).toBeNull();
  });
});

describe("isAuthenticated", () => {
  it("should return true when authenticated", () => {
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockReturnValue(JSON.stringify({ accessToken: "token", expiresAt: Date.now() + 100000 }));
    expect(isAuthenticated()).toBe(true);
  });

  it("should return false when not authenticated", () => {
    mockExistsSync.mockReturnValue(false);
    expect(isAuthenticated()).toBe(false);
  });
});

describe("getClaims", () => {
  it("should return null when no token file exists", () => {
    mockExistsSync.mockReturnValue(false);
    expect(getClaims()).toBeNull();
  });

  it("should return user claims when stored", () => {
    mockExistsSync.mockReturnValue(true);
    const claims = { sub: "user-123", email: "user@test.com", groups: ["developers"], clearance: "internal", department: "engineering", mfaVerified: true };
    mockReadFileSync.mockReturnValue(JSON.stringify({ accessToken: "token", claims, expiresAt: Date.now() + 100000 }));
    expect(getClaims()).toEqual(claims);
  });

  it("should return null when claims are absent", () => {
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockReturnValue(JSON.stringify({ accessToken: "token", expiresAt: Date.now() + 100000 }));
    expect(getClaims()).toBeNull();
  });

  it("should handle parse errors gracefully", () => {
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation(() => { throw new Error("read error"); });
    expect(getClaims()).toBeNull();
  });
});

describe("login", () => {
  const mockOidcConfig = { authorization_endpoint: "https://sso.example.com/auth", token_endpoint: "https://sso.example.com/token" };

  it("should handle OIDC config fetch failure", async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, statusText: "Not Found" });
    await expect(login()).rejects.toThrow("Failed to fetch OIDC configuration");
  });

  it("should handle network failure during config fetch", async () => {
    mockFetch.mockRejectedValueOnce(new Error("Network error"));
    await expect(login()).rejects.toThrow("Network error");
  });

  it("should handle server startup failure", async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockOidcConfig) });
    const server = { listen: vi.fn(), close: vi.fn(), on: vi.fn((e: string, cb: (err: Error) => void) => { if (e === "error") cb(new Error("port in use")); }) };
    mockCreateServer.mockReturnValue(server);
    await expect(login()).rejects.toThrow("Failed to start callback server");
  });


});
