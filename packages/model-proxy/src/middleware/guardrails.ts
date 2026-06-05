/**
 * Guardrails middleware.
 *
 * Scans both incoming requests and outgoing responses for:
 * - **PII patterns**: SSN, credit cards, emails, phone numbers
 * - **Prompt injection**: System prompt overrides, DAN mode, role impersonation
 * - **Sensitive keywords**: CONFIDENTIAL, INTERNAL USE ONLY, CUI markers
 * - **CUI data exfiltration**: Scans model output for CUI patterns
 *
 * Returns metadata that is attached to the response for audit trail purposes.
 * When a request is flagged, the proxy can be configured to block, log, or
 * sanitize the content depending on the environment policy mode.
 *
 * @module middleware/guardrails
 */

import type { ChatMessage } from "@forge/shared";
import {
  scanForPII,
  scanForInjection,
  scanForSensitiveKeywords,
  scanText,
  type GuardrailResult,
} from "../utils/patterns.js";

/**
 * Guardrail configuration for a given environment.
 */
export interface GuardrailConfig {
  /** Whether to block requests that contain PII. */
  blockPII: boolean;
  /** Whether to block requests with prompt injection attempts. */
  blockInjection: boolean;
  /** Whether to block requests with sensitive keywords. */
  blockKeywords: boolean;
  /** Whether to block responses that contain CUI data. */
  blockCuiOutput: boolean;
  /** Whether to scan model output for CUI exfiltration. */
  scanOutput: boolean;
  /** Whether to mask detected PII in the response (future: sanitize). */
  maskPII: boolean;
}

/**
 * Default guardrail configuration.
 * In production, these values come from the model registry entry's settings.
 */
export const DEFAULT_GUARDRAIL_CONFIG: GuardrailConfig = {
  blockPII: true,
  blockInjection: true,
  blockKeywords: true,
  blockCuiOutput: true,
  scanOutput: true,
  maskPII: false,
};

/**
 * Result of guardrail scanning for a complete request/response cycle.
 */
export interface GuardrailCheckResult {
  /** Scans on the request messages. */
  request: GuardrailResult;
  /** Scans on the provider response content (if applicable). */
  response?: GuardrailResult;
  /** Whether the request should be allowed to proceed. */
  allowed: boolean;
  /** Whether the response should be sent back. */
  responseAllowed: boolean;
  /** Action taken: "allow", "block", "flag". */
  action: "allow" | "block" | "flag";
}

/**
 * Scan incoming request messages for policy violations.
 *
 * @param messages - The chat messages to scan.
 * @param config - Guardrail configuration.
 * @returns Guardrail check result for the request.
 */
export function checkRequestGuardrails(
  messages: ChatMessage[],
  config: GuardrailConfig = DEFAULT_GUARDRAIL_CONFIG,
): GuardrailCheckResult {
  const allText = messages.map((m) => `[${m.role}]: ${m.content}`).join("\n");
  const piiResult = scanForPII(allText);
  const injectionResult = scanForInjection(allText);
  const keywordResult = scanForSensitiveKeywords(allText);

  const flaggedPatterns: string[] = [
    ...piiResult.patterns.map((p) => `pii:${p}`),
    ...injectionResult.patterns.map((p) => `injection:${p.slice(0, 80)}`),
    ...keywordResult.map((k) => `keyword:${k}`),
  ];

  const hasPII = piiResult.found;
  const hasInjection = !injectionResult.safe;
  const hasKeywords = keywordResult.length > 0;

  const shouldBlock =
    (hasPII && config.blockPII) ||
    (hasInjection && config.blockInjection) ||
    (hasKeywords && config.blockKeywords);

  return {
    request: {
      isSafe: !hasInjection && flaggedPatterns.length === 0,
      outputFlagged: flaggedPatterns.length > 0,
      flaggedPatterns,
    },
    allowed: !shouldBlock,
    responseAllowed: true,
    action: shouldBlock ? "block" : flaggedPatterns.length > 0 ? "flag" : "allow",
  };
}

/**
 * Scan model output for CUI data exfiltration and policy violations.
 *
 * @param content - The model's generated text content.
 * @param modelConfig - Optional model-specific configuration (blockCuiInOutput).
 * @param config - Guardrail configuration.
 * @returns Guardrail check result for the response.
 */
export function checkResponseGuardrails(
  content: string,
  blockCuiInOutput?: boolean,
  config: GuardrailConfig = DEFAULT_GUARDRAIL_CONFIG,
): GuardrailCheckResult {
  const result = scanText(content);

  const shouldBlockResponse =
    (result.outputFlagged && config.blockCuiOutput) ||
    (result.outputFlagged && blockCuiInOutput === true);

  return {
    request: {
      isSafe: true,
      outputFlagged: false,
      flaggedPatterns: [],
    },
    response: result,
    allowed: true,
    responseAllowed: !shouldBlockResponse,
    action: shouldBlockResponse ? "block" : result.outputFlagged ? "flag" : "allow",
  };
}
