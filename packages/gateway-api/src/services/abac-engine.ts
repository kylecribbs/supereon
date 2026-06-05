import type {
  ABACPolicy,
  ABACCheckResponse,
  UserClaims,
  Environment,
  ClearanceLevel,
} from "@forge/shared";

/**
 * Clearance-level numeric map used for comparison.
 * Higher index = higher sensitivity.
 */
const CLEARANCE_ORDER: ClearanceLevel[] = [
  "public",
  "internal",
  "confidential",
  "CUI",
  "classified",
];

/** Default policies applied when no user-supplied policies are provided. */
const DEFAULT_POLICIES: ABACPolicy[] = [
  {
    id: "env-clearance",
    name: "Environment Clearance Requirement",
    description: "Production deployments require at least 'confidential' clearance.",
    environment: ["production"],
    rules: [
      {
        action: "deploy",
        resource: "production",
        conditions: [
          { attribute: "clearance", operator: "gte", value: "confidential" },
        ],
        effect: "allow",
      },
    ],
  },
  {
    id: "prod-mfa",
    name: "Production MFA Requirement",
    description: "All production changes require MFA verification.",
    environment: ["production"],
    rules: [
      {
        action: "*",
        resource: "*",
        conditions: [
          { attribute: "mfaVerified", operator: "eq", value: true },
        ],
        effect: "allow",
      },
    ],
  },
  {
    id: "security-override",
    name: "Security Admin Override",
    description: "Security administrators can override standard gates.",
    environment: ["dev", "staging", "production"],
    rules: [
      {
        action: "*",
        resource: "*",
        conditions: [
          { attribute: "groups", operator: "contains", value: "security-team" },
        ],
        effect: "allow",
      },
    ],
  },
  {
    id: "prod-curfew",
    name: "Production Curfew",
    description: "No production changes between 00:00-06:00 UTC.",
    environment: ["production"],
    rules: [
      {
        action: "deploy",
        resource: "production",
        conditions: [
          { attribute: "timeOfDay", operator: "gte", value: 6 },
          { attribute: "timeOfDay", operator: "lte", value: 24 },
        ],
        effect: "deny",
      },
    ],
  },
];

/**
 * In-process ABAC (Attribute-Based Access Control) evaluation engine.
 *
 * Evaluates a set of {@link ABACPolicy} rules against user claims,
 * action, resource, and environment to produce an allow/deny decision.
 */
export class ABACEngine {
  private readonly policies: ABACPolicy[];

  /**
   * @param policies - Policy definitions. Falls back to built-in defaults when empty.
   */
  constructor(policies: ABACPolicy[] = []) {
    this.policies = policies.length > 0 ? policies : DEFAULT_POLICIES;
  }

  /**
   * Evaluate whether an action on a resource is permitted for the given user
   * in the specified environment.
   *
   * @param action    - The action being performed (e.g. "deploy").
   * @param resource  - The target resource (e.g. "production").
   * @param claims    - Authenticated user claims.
   * @param env       - The target deployment environment.
   * @returns An {@link ABACCheckResponse} with the access decision.
   */
  evaluate(
    action: string,
    resource: string,
    claims: UserClaims,
    env: Environment,
  ): ABACCheckResponse {
    const relevantPolicies = this.policies.filter(
      (p) =>
        (p.environment as readonly string[]).includes(env) ||
        (p.environment as readonly string[]).includes("*"),
    );

    // Gather attributes for evaluation
    const attrs: Record<string, unknown> = {
      clearance: claims.clearance,
      mfaVerified: claims.mfaVerified,
      department: claims.department,
      groups: claims.groups,
      project: claims.project,
      sub: claims.sub,
      email: claims.email,
      timeOfDay: new Date().getUTCHours(),
    };

    const missingAttributes: string[] = [];

    for (const policy of relevantPolicies) {
      for (const rule of policy.rules) {
        if (!this.matchesPattern(rule.action, action)) continue;
        if (!this.matchesPattern(rule.resource, resource)) continue;

        const conditionsMet = rule.conditions.every((cond) => {
          const attrValue = attrs[cond.attribute];
          if (attrValue === undefined) {
            missingAttributes.push(cond.attribute);
            return false; // Attribute not available → condition fails
          }
          return this.evaluateCondition(attrValue, cond.operator, cond.value);
        });

        if (conditionsMet) {
          if (rule.effect === "allow") {
            return { allowed: true };
          }
          // deny rule matched
          return {
            allowed: false,
            reason: `Denied by policy "${policy.name}" (rule: ${rule.action}:${rule.resource})`,
            missingAttributes: missingAttributes.length > 0 ? missingAttributes : undefined,
          };
        }
      }
    }

    // Default: deny if no rule explicitly allowed the action
    return {
      allowed: false,
      reason: "Default deny — no policy matched the request",
    };
  }

  /**
   * Check whether a pattern (which may be "*") matches a concrete value.
   */
  private matchesPattern(pattern: string, value: string): boolean {
    if (pattern === "*") return true;
    return pattern === value;
  }

  /**
   * Evaluate a single ABAC condition against the provided attribute value.
   */
  private evaluateCondition(
    attrValue: unknown,
    operator: string,
    conditionValue: unknown,
  ): boolean {
    switch (operator) {
      case "eq":
        return attrValue === conditionValue;
      case "ne":
        return attrValue !== conditionValue;
      case "in":
        return (
          Array.isArray(conditionValue) &&
          conditionValue.includes(attrValue)
        );
      case "gte":
        return this.compareValues(attrValue, conditionValue) >= 0;
      case "lte":
        return this.compareValues(attrValue, conditionValue) <= 0;
      case "contains":
        return (
          Array.isArray(attrValue) &&
          (attrValue as unknown[]).includes(conditionValue)
        );
      default:
        return false;
    }
  }

  /**
   * Compare two values that may be strings or numbers.
   * ClearanceLevel strings are compared by their ordinal rank.
   */
  private compareValues(a: unknown, b: unknown): number {
    // Clearance level comparison
    if (typeof a === "string" && typeof b === "string") {
      const aIdx = CLEARANCE_ORDER.indexOf(a as ClearanceLevel);
      const bIdx = CLEARANCE_ORDER.indexOf(b as ClearanceLevel);
      if (aIdx !== -1 && bIdx !== -1) {
        return aIdx - bIdx;
      }
    }
    // Numeric comparison
    if (typeof a === "number" && typeof b === "number") {
      return a - b;
    }
    // String comparison fallback
    if (typeof a === "string" && typeof b === "string") {
      return a.localeCompare(b);
    }
    return String(a).localeCompare(String(b));
  }
}
