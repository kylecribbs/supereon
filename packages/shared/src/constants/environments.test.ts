import { describe, it, expect } from "vitest";
import {
  ENVIRONMENT_CONFIGS,
  ENVIRONMENT_IMPACT_LEVELS,
  ENVIRONMENT_LABELS,
  ENVIRONMENT_ORDER,
  isValidEnvironment,
} from "./environments.js";

const KNOWN_ENVIRONMENTS = ["dev", "staging", "production"] as const;

describe("ENVIRONMENT_ORDER", () => {
  it("has exactly 3 environments", () => {
    expect(ENVIRONMENT_ORDER.length).toBe(3);
  });

  it("is ordered dev, staging, production", () => {
    expect(ENVIRONMENT_ORDER).toEqual(["dev", "staging", "production"]);
  });
});

describe("ENVIRONMENT_CONFIGS", () => {
  it("contains all 3 environments", () => {
    for (const env of KNOWN_ENVIRONMENTS) {
      expect(ENVIRONMENT_CONFIGS).toHaveProperty(env);
    }
  });

  it("dev has policyMode 'warning'", () => {
    expect(ENVIRONMENT_CONFIGS["dev"].policyMode).toBe("warning");
  });

  it("staging has policyMode 'enforce'", () => {
    expect(ENVIRONMENT_CONFIGS["staging"].policyMode).toBe("enforce");
  });

  it("production has policyMode 'strict'", () => {
    expect(ENVIRONMENT_CONFIGS["production"].policyMode).toBe("strict");
  });

  it("dev does not require image signature", () => {
    expect(ENVIRONMENT_CONFIGS["dev"].requireImageSignature).toBe(false);
  });

  it("staging requires image signature", () => {
    expect(ENVIRONMENT_CONFIGS["staging"].requireImageSignature).toBe(true);
  });

  it("production requires image signature", () => {
    expect(ENVIRONMENT_CONFIGS["production"].requireImageSignature).toBe(true);
  });

  it("network policy progresses from permissive to restrictive", () => {
    expect(ENVIRONMENT_CONFIGS["dev"].networkPolicyMode).toBe("permissive");
    expect(ENVIRONMENT_CONFIGS["staging"].networkPolicyMode).toBe("standard");
    expect(ENVIRONMENT_CONFIGS["production"].networkPolicyMode).toBe("restrictive");
  });

  it("audit level progresses from debug to warn", () => {
    expect(ENVIRONMENT_CONFIGS["dev"].auditLevel).toBe("debug");
    expect(ENVIRONMENT_CONFIGS["staging"].auditLevel).toBe("info");
    expect(ENVIRONMENT_CONFIGS["production"].auditLevel).toBe("warn");
  });

  describe("session timeout decreases from dev to production", () => {
    it("dev is 8 hours", () => {
      expect(ENVIRONMENT_CONFIGS["dev"].sessionTimeoutMs).toBe(8 * 60 * 60 * 1000);
    });

    it("staging is 4 hours", () => {
      expect(ENVIRONMENT_CONFIGS["staging"].sessionTimeoutMs).toBe(4 * 60 * 60 * 1000);
    });

    it("production is 2 hours", () => {
      expect(ENVIRONMENT_CONFIGS["production"].sessionTimeoutMs).toBe(2 * 60 * 60 * 1000);
    });
  });

  describe("resource quotas scale up", () => {
    it("dev quota has minimal resources", () => {
      const q = ENVIRONMENT_CONFIGS["dev"].quota;
      expect(q.cpu).toBe("1");
      expect(q.memory).toBe("2Gi");
      expect(q.maxReplicas).toBe(2);
    });

    it("staging quota has moderate resources", () => {
      const q = ENVIRONMENT_CONFIGS["staging"].quota;
      expect(q.cpu).toBe("2");
      expect(q.memory).toBe("4Gi");
      expect(q.maxReplicas).toBe(3);
    });

    it("production quota has the most resources", () => {
      const q = ENVIRONMENT_CONFIGS["production"].quota;
      expect(q.cpu).toBe("4");
      expect(q.memory).toBe("8Gi");
      expect(q.maxReplicas).toBe(6);
    });
  });

  describe("postgres config scales up", () => {
    it("dev postgres has 1 node, 1 core, 2GB RAM", () => {
      const pg = ENVIRONMENT_CONFIGS["dev"].postgres;
      expect(pg.nodes).toBe(1);
      expect(pg.cores).toBe(1);
      expect(pg.ramGb).toBe(2);
      expect(pg.replicationFactor).toBe(1);
    });

    it("staging postgres has 2 nodes, 2 cores, 8GB RAM", () => {
      const pg = ENVIRONMENT_CONFIGS["staging"].postgres;
      expect(pg.nodes).toBe(2);
      expect(pg.cores).toBe(2);
      expect(pg.ramGb).toBe(8);
      expect(pg.replicationFactor).toBe(2);
    });

    it("production postgres has 3 nodes, 4 cores, 16GB RAM", () => {
      const pg = ENVIRONMENT_CONFIGS["production"].postgres;
      expect(pg.nodes).toBe(3);
      expect(pg.cores).toBe(4);
      expect(pg.ramGb).toBe(16);
      expect(pg.replicationFactor).toBe(3);
    });
  });

  describe("scan config", () => {
    it("dev does not block on any vulnerabilities", () => {
      expect(ENVIRONMENT_CONFIGS["dev"].scan.blockOnCritical).toBe(false);
      expect(ENVIRONMENT_CONFIGS["dev"].scan.blockOnAny).toBe(false);
    });

    it("staging blocks only on critical", () => {
      expect(ENVIRONMENT_CONFIGS["staging"].scan.blockOnCritical).toBe(true);
      expect(ENVIRONMENT_CONFIGS["staging"].scan.blockOnAny).toBe(false);
    });

    it("production blocks on all vulnerabilities", () => {
      expect(ENVIRONMENT_CONFIGS["production"].scan.blockOnCritical).toBe(true);
      expect(ENVIRONMENT_CONFIGS["production"].scan.blockOnAny).toBe(true);
    });
  });

  it("every config has all required fields", () => {
    for (const [env, config] of Object.entries(ENVIRONMENT_CONFIGS)) {
      expect(config).toHaveProperty("quota");
      expect(config).toHaveProperty("postgres");
      expect(config).toHaveProperty("policyMode");
      expect(config).toHaveProperty("scan");
      expect(config).toHaveProperty("requireImageSignature");
      expect(config).toHaveProperty("networkPolicyMode");
      expect(config).toHaveProperty("auditLevel");
      expect(config).toHaveProperty("sessionTimeoutMs");
    }
  });
});

describe("ENVIRONMENT_IMPACT_LEVELS", () => {
  it("has all 3 environments", () => {
    for (const env of KNOWN_ENVIRONMENTS) {
      expect(ENVIRONMENT_IMPACT_LEVELS).toHaveProperty(env);
    }
  });

  it("dev is 'low'", () => {
    expect(ENVIRONMENT_IMPACT_LEVELS["dev"]).toBe("low");
  });

  it("staging is 'moderate'", () => {
    expect(ENVIRONMENT_IMPACT_LEVELS["staging"]).toBe("moderate");
  });

  it("production is 'high'", () => {
    expect(ENVIRONMENT_IMPACT_LEVELS["production"]).toBe("high");
  });
});

describe("ENVIRONMENT_LABELS", () => {
  it("has all 3 environments", () => {
    for (const env of KNOWN_ENVIRONMENTS) {
      expect(ENVIRONMENT_LABELS).toHaveProperty(env);
    }
  });

  it("dev is 'Development'", () => {
    expect(ENVIRONMENT_LABELS["dev"]).toBe("Development");
  });

  it("staging is 'Staging'", () => {
    expect(ENVIRONMENT_LABELS["staging"]).toBe("Staging");
  });

  it("production is 'Production'", () => {
    expect(ENVIRONMENT_LABELS["production"]).toBe("Production");
  });
});

describe("isValidEnvironment", () => {
  it("returns true for 'dev'", () => {
    expect(isValidEnvironment("dev")).toBe(true);
  });

  it("returns true for 'staging'", () => {
    expect(isValidEnvironment("staging")).toBe(true);
  });

  it("returns true for 'production'", () => {
    expect(isValidEnvironment("production")).toBe(true);
  });

  it("returns false for 'test'", () => {
    expect(isValidEnvironment("test")).toBe(false);
  });

  it("returns false for empty string", () => {
    expect(isValidEnvironment("")).toBe(false);
  });

  it("returns false for 'DEV' (case sensitive)", () => {
    expect(isValidEnvironment("DEV")).toBe(false);
  });

  it("returns false for 'dev ' (trailing space)", () => {
    expect(isValidEnvironment("dev ")).toBe(false);
  });

  it("returns false for undefined-style string", () => {
    expect(isValidEnvironment("undefined")).toBe(false);
  });

  it("narrows type when true", () => {
    const value: string = "dev";
    if (isValidEnvironment(value)) {
      // In this branch, value should be typed as Environment
      expect(ENVIRONMENT_CONFIGS[value]).toBeDefined();
    } else {
      expect(false).toBe("should have been recognized as dev");
    }
  });
});
