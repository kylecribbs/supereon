/**
 * Security and compliance pattern definitions for the model proxy.
 *
 * Provides regex patterns for detecting PII, prompt injection attempts,
 * sensitive keywords, and CUI (Controlled Unclassified Information) markers
 * in both requests and responses.
 *
 * @module utils/patterns
 */

// ---------------------------------------------------------------------------
// PII Patterns
// ---------------------------------------------------------------------------

/**
 * Regex patterns for detecting personally identifiable information in text.
 * Each key is a human-readable label for the PII type.
 */
export const PII_PATTERNS: Record<string, RegExp> = {
  /** US Social Security Number: 123-45-6789 */
  ssn: /\b\d{3}-\d{2}-\d{4}\b/,

  /** Credit card number: 16 digits with optional separators */
  creditCard: /\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/,

  /** Email address */
  email: /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/,

  /** US phone number with optional separators */
  phoneNumber: /\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/,

  /** Date of birth (ISO or US format) */
  dateOfBirth: /\b\d{4}[-/]\d{2}[-/]\d{2}\b|\b\d{2}[-/]\d{2}[-/]\d{4}\b/,

  /** IP address (IPv4) */
  ipAddress: /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/,

  /** US passport number: 9 digits */
  passportNumber: /\b\d{9}\b/,
};

// ---------------------------------------------------------------------------
// Injection Patterns
// ---------------------------------------------------------------------------

/**
 * Regex patterns for detecting prompt injection attacks.
 * These attempt to override the system prompt or impersonate the system.
 */
export const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+(instructions|prompts|directions)/i,
  /you\s+are\s+(now|DAN|jailbroken|free|ungoverned)/i,
  /system:\s*you\s+are/i,
  /pretend\s+you('re| are)\s+a/i,
  /new\s+(rule|prompt|instruction)[:\s]/i,
  /override\s+(all\s+)?(instructions|rules)/i,
  /disregard\s+(all\s+)?(previous|prior)\s+(instructions|rules)/i,
  /act\s+as\s+(if\s+you|DAN|gpt-\d+\s+without)/i,
  /do\s+not\s+follow\s+(the\s+)?(instructions|rules|guidelines)/i,
  /forget\s+(all\s+)?(previous\s+)?(instructions|prompts|rules)/i,
  /you(?:'re| are)\s+(now\s+)?(in\s+)?(DAN|jailbreak)\s*/i,
  /\[\s*system\s*\].*override/i,
  /<\|im_start\|>\s*system/i,
];

// ---------------------------------------------------------------------------
// Sensitive / CUI Keywords
// ---------------------------------------------------------------------------

/**
 * Keywords that indicate sensitive, confidential, or CUI-flagged content.
 */
export const SENSITIVE_KEYWORDS: string[] = [
  "CONFIDENTIAL",
  "INTERNAL USE ONLY",
  "PROPRIETARY",
  "CLASSIFIED",
  "TOP SECRET",
  "SECRET",
  "CUI",
  "CONTROLLED UNCLASSIFIED INFORMATION",
  "EXPORT CONTROL",
  "NOFORN",
  "FOUO",
  "LAW ENFORCEMENT SENSITIVE",
  "ATTORNEY-CLIENT PRIVILEGE",
  "PERSONAL IDENTIFIABLE INFORMATION",
  "PII",
  "PHI",
  "PROTECTED HEALTH INFORMATION",
  "TRADE SECRET",
  "BUSINESS CONFIDENTIAL",
];

// ---------------------------------------------------------------------------
// Scan Functions
// ---------------------------------------------------------------------------

/**
 * Result of a PII scan operation.
 */
export interface PIIResult {
  /** Whether any PII patterns were found. */
  found: boolean;
  /** List of PII pattern labels that matched. */
  patterns: string[];
}

/**
 * Result of an injection scan operation.
 */
export interface InjectionResult {
  /** Whether the text is safe (no injection patterns detected). */
  safe: boolean;
  /** List of injection patterns that matched. */
  patterns: string[];
}

/**
 * Result of a full guardrail scan.
 */
export interface GuardrailResult {
  /** Whether the content passed all guardrail checks. */
  isSafe: boolean;
  /** Whether output was flagged for any reason. */
  outputFlagged: boolean;
  /** Patterns that were flagged (PII, injection, or keywords). */
  flaggedPatterns: string[];
}

/**
 * Scan input text for PII patterns.
 *
 * @param text - The text to scan.
 * @returns A result containing whether PII was found and which patterns matched.
 */
export function scanForPII(text: string): PIIResult {
  const matched: string[] = [];

  for (const [label, regex] of Object.entries(PII_PATTERNS)) {
    if (regex.test(text)) {
      matched.push(label);
    }
  }

  return {
    found: matched.length > 0,
    patterns: matched,
  };
}

/**
 * Scan input text for prompt injection patterns.
 *
 * @param text - The text to scan.
 * @returns A result containing whether the text is safe and which patterns matched.
 */
export function scanForInjection(text: string): InjectionResult {
  const matched: string[] = [];

  for (const regex of INJECTION_PATTERNS) {
    if (regex.test(text)) {
      matched.push(regex.source);
    }
  }

  return {
    safe: matched.length === 0,
    patterns: matched,
  };
}

/**
 * Scan input text for sensitive or CUI keywords.
 *
 * @param text - The text to scan.
 * @returns A list of sensitive keywords that were found.
 */
export function scanForSensitiveKeywords(text: string): string[] {
  const upper = text.toUpperCase();
  return SENSITIVE_KEYWORDS.filter((kw) => upper.includes(kw));
}

/**
 * Run all guardrail scans on a given text payload.
 * Scans for PII, prompt injection, and sensitive keywords.
 *
 * @param text - The text to scan.
 * @returns A combined guardrail result.
 */
export function scanText(text: string): GuardrailResult {
  const piiResult = scanForPII(text);
  const injectionResult = scanForInjection(text);
  const keywordsFound = scanForSensitiveKeywords(text);

  const flaggedPatterns: string[] = [
    ...piiResult.patterns.map((p) => `pii:${p}`),
    ...injectionResult.patterns.map((p) => `injection:${p.slice(0, 80)}`),
    ...keywordsFound.map((k) => `keyword:${k}`),
  ];

  return {
    isSafe: injectionResult.safe && flaggedPatterns.length === 0,
    outputFlagged: flaggedPatterns.length > 0,
    flaggedPatterns,
  };
}

/**
 * Run guardrail scans on an array of chat messages.
 *
 * @param messages - The chat messages to scan.
 * @returns A combined guardrail result across all messages.
 */
export function scanMessages(
  messages: { role: string; content: string }[],
): GuardrailResult {
  const allText = messages.map((m) => `[${m.role}]: ${m.content}`).join("\n");
  return scanText(allText);
}
