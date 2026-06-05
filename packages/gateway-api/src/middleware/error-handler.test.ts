import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { handleError, type ErrorResponse } from "./error-handler.js";
import { AuthError } from "./auth.js";
import { ValidationError, AuthorizationError, NotFoundError } from "../services/deployment-manager.js";
import type { ServerResponse } from "node:http";

function createMockRes(): ServerResponse {
  return {
    writeHead: vi.fn().mockReturnThis(),
    end: vi.fn().mockReturnThis(),
    headersSent: false,
  } as unknown as ServerResponse;
}

describe("handleError", () => {
  let mockRes: ServerResponse;
  let stderrSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    mockRes = createMockRes();
    stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    stderrSpy.mockRestore();
  });

  it("should return 400 for ValidationError", () => {
    const err = new ValidationError("Field 'app' is required");
    handleError(mockRes, err);
    expect(mockRes.writeHead).toHaveBeenCalledWith(400, { "content-type": "application/json" });
  });

  it("should return 401 for AuthError", () => {
    const err = new AuthError("Missing token", "MISSING_AUTH");
    handleError(mockRes, err);
    expect(mockRes.writeHead).toHaveBeenCalledWith(401, { "content-type": "application/json" });
  });

  it("should return 403 for AuthorizationError", () => {
    const err = new AuthorizationError("ABAC denied");
    handleError(mockRes, err);
    expect(mockRes.writeHead).toHaveBeenCalledWith(403, { "content-type": "application/json" });
  });

  it("should return 404 for NotFoundError", () => {
    const err = new NotFoundError("Deployment not found: abc");
    handleError(mockRes, err);
    expect(mockRes.writeHead).toHaveBeenCalledWith(404, { "content-type": "application/json" });
  });

  it("should return 500 for unknown Error types", () => {
    const err = new Error("Something unexpected happened");
    handleError(mockRes, err);
    expect(mockRes.writeHead).toHaveBeenCalledWith(500, { "content-type": "application/json" });
  });

  it("should return 500 for non-Error thrown values", () => {
    handleError(mockRes, "string error");
    expect(mockRes.writeHead).toHaveBeenCalledWith(500, { "content-type": "application/json" });
  });

  it("should log stack trace for 500 errors", () => {
    const err = new Error("Internal failure");
    handleError(mockRes, err);
    expect(stderrSpy).toHaveBeenCalled();
    const logArg = JSON.parse(stderrSpy.mock.calls[0][0] as string);
    expect(logArg.level).toBe("error");
    expect(logArg.message).toBe("Internal failure");
    expect(logArg.stack).toBeDefined();
  });

  it("should NOT log stack trace for handled error types (400, 401, etc.)", () => {
    const err = new ValidationError("Bad input");
    handleError(mockRes, err);
    expect(stderrSpy).not.toHaveBeenCalled();
  });

  it("should produce the correct error response body", () => {
    const err = new AuthError("Token expired", "TOKEN_EXPIRED");
    handleError(mockRes, err);

    const body = JSON.parse((mockRes.end as ReturnType<typeof vi.fn>).mock.calls[0][0] as string) as ErrorResponse;
    expect(body.error.code).toBe("AUTH_ERROR");
    expect(body.error.message).toBe("Token expired");
  });

  it("should do nothing if headers already sent", () => {
    (mockRes as any).headersSent = true;
    const err = new NotFoundError("Not found");
    handleError(mockRes, err);
    expect(mockRes.writeHead).not.toHaveBeenCalled();
    expect(mockRes.end).not.toHaveBeenCalled();
  });

  it("should handle null/undefined errors without crashing", () => {
    handleError(mockRes, null);
    expect(mockRes.writeHead).toHaveBeenCalledWith(500, { "content-type": "application/json" });
  });

  it("should include the original error message in the 500 response", () => {
    const err = new Error("db connection failed");
    handleError(mockRes, err);
    const body = JSON.parse((mockRes.end as ReturnType<typeof vi.fn>).mock.calls[0][0] as string) as ErrorResponse;
    expect(body.error.message).toBe("An unexpected error occurred");
    expect(body.error.code).toBe("INTERNAL_ERROR");
  });
});
