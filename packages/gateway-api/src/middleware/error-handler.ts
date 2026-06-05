import type { ServerResponse } from "node:http";
import { AuthError } from "./auth.js";
import { ValidationError, AuthorizationError, NotFoundError } from "../services/deployment-manager.js";

/**
 * Error response shape returned to API clients.
 */
export interface ErrorResponse {
  error: {
    code: string;
    message: string;
  };
}

/**
 * Map of error class names to HTTP status codes and error codes.
 */
const ERROR_MAP: Array<{
  class: new (...args: never[]) => Error;
  status: number;
  code: string;
}> = [
  { class: ValidationError, status: 400, code: "VALIDATION_ERROR" },
  { class: AuthError, status: 401, code: "AUTH_ERROR" },
  { class: AuthorizationError, status: 403, code: "AUTHORIZATION_ERROR" },
  { class: NotFoundError, status: 404, code: "NOT_FOUND" },
];

/**
 * Global error handler.
 *
 * Catches any error thrown during request processing and writes a
 * structured JSON error response.  Unknown/unexpected errors are
 * returned as 500 INTERNAL_ERROR with a generic message (the original
 * error is logged to stderr for debugging).
 *
 * @param res   - The server response object.
 * @param err   - The thrown error.
 */
export function handleError(res: ServerResponse, err: unknown): void {
  // Determine the HTTP status code and error code
  let status = 500;
  let code = "INTERNAL_ERROR";
  let message = "An unexpected error occurred";

  if (err instanceof Error) {
    for (const mapping of ERROR_MAP) {
      if (err instanceof mapping.class) {
        status = mapping.status;
        code = mapping.code;
        message = err.message;
        break;
      }
    }

    // If we're in the 500 path, log the full stack trace.
    if (status === 500) {
      process.stderr.write(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: "error",
          message: err.message,
          stack: err.stack,
        }) + "\n",
      );
    }
  }

  const body: ErrorResponse = {
    error: { code, message },
  };

  // Ensure headers haven't already been sent
  if (res.headersSent) return;

  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}
