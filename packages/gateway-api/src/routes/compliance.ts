import type { ServerResponse } from "node:http";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import type { ComplianceService } from "../services/compliance-service.js";
import { ComplianceMonitor } from "../services/compliance-monitor.js";
import { handleError } from "../middleware/error-handler.js";

// ── Types ─────────────────────────────────────────────────────

interface ComplianceDeps {
  complianceService: ComplianceService;
  complianceMonitor: ComplianceMonitor;
}

// ── Helpers ──────────────────────────────────────────────────

const FAMILIES = ["AC", "AU", "CM", "IA", "IR", "RA", "SC", "SI"];

/**
 * Build a per-family summary from an array of check results.
 */
function buildFamilySummary(results: Awaited<ReturnType<ComplianceMonitor["runAllChecks"]>>) {
  return FAMILIES.map((family) => {
    const familyResults = results.filter((r) => r.controlId.startsWith(`${family}-`));
    const total = familyResults.length;
    const compliant = familyResults.filter((r) => r.status === "compliant").length;
    const nonCompliant = familyResults.filter((r) => r.status === "non-compliant").length;
    const partial = familyResults.filter((r) => r.status === "partial").length;
    const notApplicable = familyResults.filter((r) => r.status === "not-applicable").length;
    const driftDetected = familyResults.some((r) => r.driftDetected);

    return {
      family,
      total,
      compliant,
      nonCompliant,
      partial,
      notApplicable,
      driftDetected,
      score: total > 0 ? Math.round(((compliant + partial * 0.5) / total) * 100) : 0,
    };
  });
}

// ── Route Handlers ────────────────────────────────────────────

/**
 * GET /gateway/compliance/:app
 *
 * Returns the aggregated NIST 800-53 compliance status for an application.
 *
 * Response `200`:
 * ```json
 * {
 *   "appName": "my-app",
 *   "environment": "dev",
 *   "impact": "low",
 *   "totalControls": 26,
 *   "implemented": 0,
 *   "partial": 0,
 *   "planned": 26,
 *   "notApplicable": 0,
 *   "lastAssessment": "...",
 *   "driftDetected": false
 * }
 * ```
 */
export function complianceHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  deps: { complianceService: ComplianceService },
  params: Record<string, string>,
): void {
  (async () => {
    try {
      const appName = params["app"];
      if (!appName) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: { code: "VALIDATION_ERROR", message: "Missing application name in path" },
          }),
        );
        return;
      }

      const status = await deps.complianceService.getCompliance(appName);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(status));
    } catch (err) {
      handleError(res, err);
    }
  })();
}

/**
 * GET /gateway/compliance/status
 *
 * Returns the overall compliance score and per-family summary.
 */
export function complianceStatusHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  deps: ComplianceDeps,
  _params: Record<string, string>,
): void {
  (async () => {
    try {
      const results = await deps.complianceMonitor.runAllChecks();
      const score = deps.complianceMonitor.calculateScore(results);
      const families = buildFamilySummary(results);

      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          overallScore: score,
          totalControls: results.length,
          compliant: results.filter((r) => r.status === "compliant").length,
          nonCompliant: results.filter((r) => r.status === "non-compliant").length,
          partial: results.filter((r) => r.status === "partial").length,
          notApplicable: results.filter((r) => r.status === "not-applicable").length,
          families,
          lastChecked: new Date().toISOString(),
        }),
      );
    } catch (err) {
      handleError(res, err);
    }
  })();
}

/**
 * GET /gateway/compliance/controls
 *
 * Returns detailed per-control status with evidence for all 22 NIST controls.
 */
export function complianceControlsHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  deps: ComplianceDeps,
  _params: Record<string, string>,
): void {
  (async () => {
    try {
      const results = await deps.complianceMonitor.runAllChecks();

      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ controls: results }));
    } catch (err) {
      handleError(res, err);
    }
  })();
}

/**
 * GET /gateway/compliance/drift
 *
 * Returns drift detection results.
 */
export function complianceDriftHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  deps: ComplianceDeps,
  _params: Record<string, string>,
): void {
  (async () => {
    try {
      const drift = await deps.complianceMonitor.detectDrift();

      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ drift, count: drift.length }));
    } catch (err) {
      handleError(res, err);
    }
  })();
}

/**
 * POST /gateway/compliance/run-checks
 *
 * Triggers a manual compliance check run.
 */
export function complianceRunChecksHandler(
  _req: AuthenticatedRequest,
  res: ServerResponse,
  _body: unknown,
  deps: ComplianceDeps,
  _params: Record<string, string>,
): void {
  (async () => {
    try {
      const results = await deps.complianceMonitor.runAllChecks();
      await deps.complianceMonitor.storeResults(results);

      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          message: "Compliance check run completed",
          totalControls: results.length,
          results,
        }),
      );
    } catch (err) {
      handleError(res, err);
    }
  })();
}
