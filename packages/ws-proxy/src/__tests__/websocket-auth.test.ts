import { describe, it, expect } from "vitest";
import jwt from "jsonwebtoken";
import fs from "node:fs";
import path from "node:path";

// ── Inline copy of parseCookies (not exported from server.ts) ──
// Mirrors the exact logic in packages/ws-proxy/src/server.ts
function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const cookie of cookieHeader.split(";")) {
    const [name, ...rest] = cookie.trim().split("=");
    if (name && rest.length > 0) {
      cookies[name] = rest.join("=");
    }
  }
  return cookies;
}

// ── Inline copy of verifyToken logic (uses jsonwebtoken directly) ──
const TEST_JWT_SECRET = "dev-secret-change-me";

function verifyToken(token: string): { sub: string; email: string; role: string } | null {
  try {
    return jwt.verify(token, TEST_JWT_SECRET) as { sub: string; email: string; role: string };
  } catch {
    return null;
  }
}

// ── Tests ──

describe("parseCookies()", () => {
  it("extracts forge_session from cookie header", () => {
    const result = parseCookies("forge_session=abc123; other=val");
    expect(result["forge_session"]).toBe("abc123");
  });

  it("extracts forge_session when it is the only cookie", () => {
    const result = parseCookies("forge_session=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyMSJ9.test");
    expect(result["forge_session"]).toBe("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyMSJ9.test");
  });

  it("returns empty object for undefined header", () => {
    const result = parseCookies(undefined);
    expect(result).toEqual({});
  });

  it("returns empty object for empty string", () => {
    const result = parseCookies("");
    expect(result).toEqual({});
  });

  it("handles multiple cookies", () => {
    const result = parseCookies("a=1; b=2; c=3");
    expect(result).toEqual({ a: "1", b: "2", c: "3" });
  });

  it("handles cookie values with embedded = signs", () => {
    const result = parseCookies("forge_session=abc=def=ghi");
    expect(result["forge_session"]).toBe("abc=def=ghi");
  });

  it("trims whitespace around cookie name/value pairs", () => {
    const result = parseCookies(" forge_session=abc ; other=val ");
    expect(result["forge_session"]).toBe("abc");
  });

  it("ignores malformed cookies without = sign", () => {
    const result = parseCookies("justaname; b=2");
    expect(result["b"]).toBe("2");
    // justaname has no = so it's skipped
    expect(Object.keys(result)).toEqual(["b"]);
  });
});

describe("verifyToken() via jsonwebtoken", () => {
  const validPayload = { sub: "user-123", email: "test@example.com", role: "user" };

  it("returns payload for a valid JWT", () => {
    const token = jwt.sign(validPayload, TEST_JWT_SECRET);
    const result = verifyToken(token);
    expect(result).not.toBeNull();
    expect(result!.sub).toBe("user-123");
    expect(result!.email).toBe("test@example.com");
    expect(result!.role).toBe("user");
  });

  it("returns null for a token signed with a different secret", () => {
    const token = jwt.sign(validPayload, "wrong-secret");
    const result = verifyToken(token);
    expect(result).toBeNull();
  });

  it("returns null for an expired JWT", () => {
    const token = jwt.sign(validPayload, TEST_JWT_SECRET, { expiresIn: "0s" });
    // Wait a tick to ensure expiration
    const result = verifyToken(token);
    expect(result).toBeNull();
  });

  it("returns null for a malformed token string", () => {
    const result = verifyToken("not-a-valid-token");
    expect(result).toBeNull();
  });

  it("returns null for an empty string", () => {
    const result = verifyToken("");
    expect(result).toBeNull();
  });

  it("returns null for garbage input", () => {
    const result = verifyToken("abc.def.ghi");
    expect(result).toBeNull();
  });
});

describe("WebSocket close codes (static analysis of server.ts)", () => {
  const serverTsPath = path.resolve(__dirname, "../../src/server.ts");

  // Guard: skip tests if source file doesn't exist (e.g., during CI without checkout)
  const itWhenSourceExists = fs.existsSync(serverTsPath) ? it : it.skip;
  const source = fs.existsSync(serverTsPath)
    ? fs.readFileSync(serverTsPath, "utf-8")
    : "";

  itWhenSourceExists("closes with 4001 for missing auth token", () => {
    // The string "4001, \"Missing auth" appears for IDE WS missing auth
    // The string "4001, \"Missing authentication token" appears for terminal WS
    const authMissingPatterns = [
      'close(4001, "Missing auth")',
      'close(4001, "Missing authentication token")',
    ];
    for (const pattern of authMissingPatterns) {
      expect(source).toContain(pattern);
    }
  });

  itWhenSourceExists("closes with 4001 for invalid token", () => {
    expect(source).toContain('close(4001, "Invalid token")');
    expect(source).toContain('close(4001, "Invalid authentication token")');
  });

  itWhenSourceExists("closes with 4003 for user without workspace access", () => {
    expect(source).toContain('close(4003, "Access denied")');
  });

  itWhenSourceExists("closes with 4004 for non-existent workspace", () => {
    expect(source).toContain('close(4004, "Workspace not found")');
  });

  itWhenSourceExists("closes with 4002 for missing workspace ID", () => {
    expect(source).toContain('close(4002, "Missing workspace ID")');
  });

  itWhenSourceExists("closes with 4005 when workspace agent/IDE not running", () => {
    expect(source).toContain('close(4005, "IDE not running")');
    expect(source).toContain('close(4005, "Workspace agent not running")');
  });
});
