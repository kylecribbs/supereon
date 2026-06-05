import { describe, it, expect } from "vitest";
import { EvidenceCollector } from "./evidence.js";
import type { EvidenceSource } from "../types.js";

describe("EvidenceCollector", () => {
  const collector = new EvidenceCollector();

  describe("collectOpaEvidence", () => {
    it("returns OPA policy evidence", async () => {
      const evidence = await collector.collectOpaEvidence();
      expect(evidence.size).toBeGreaterThan(0);
    });

    it("contains no-privileged policy reference", async () => {
      const evidence = await collector.collectOpaEvidence();
      expect(evidence.has("opa:no-privileged-containers")).toBe(true);
    });

    it("contains resource limits policy reference", async () => {
      const evidence = await collector.collectOpaEvidence();
      expect(evidence.has("opa:resource-limits")).toBe(true);
    });

    it("contains ABAC policy reference", async () => {
      const evidence = await collector.collectOpaEvidence();
      expect(evidence.has("opa:abac-policy")).toBe(true);
    });

    it("returns valid Rego policy content", async () => {
      const evidence = await collector.collectOpaEvidence();
      for (const [, content] of evidence) {
        expect(content).toContain("package");
        expect(content.length).toBeGreaterThan(20);
      }
    });
  });

  describe("collectHelmEvidence", () => {
    it("returns Helm chart evidence", async () => {
      const evidence = await collector.collectHelmEvidence();
      expect(evidence.size).toBeGreaterThan(0);
    });

    it("contains network policy reference", async () => {
      const evidence = await collector.collectHelmEvidence();
      expect(evidence.has("helm:network-policy")).toBe(true);
    });

    it("contains TLS config reference", async () => {
      const evidence = await collector.collectHelmEvidence();
      expect(evidence.has("helm:tls-config")).toBe(true);
    });

    it("contains pod security reference", async () => {
      const evidence = await collector.collectHelmEvidence();
      expect(evidence.has("helm:pod-security")).toBe(true);
    });

    it("returns valid YAML content", async () => {
      const evidence = await collector.collectHelmEvidence();
      for (const [, content] of evidence) {
        expect(content).toContain("apiVersion");
        expect(content.length).toBeGreaterThan(30);
      }
    });
  });

  describe("collectPipelineEvidence", () => {
    it("returns pipeline scan evidence", async () => {
      const evidence = await collector.collectPipelineEvidence();
      expect(evidence.size).toBeGreaterThan(0);
    });

    it("contains trivy scan reference", async () => {
      const evidence = await collector.collectPipelineEvidence();
      expect(evidence.has("pipeline:trivy-scan")).toBe(true);
    });

    it("contains SBOM reference", async () => {
      const evidence = await collector.collectPipelineEvidence();
      expect(evidence.has("pipeline:sbom")).toBe(true);
    });

    it("contains cosign signature reference", async () => {
      const evidence = await collector.collectPipelineEvidence();
      expect(evidence.has("pipeline:cosign-signature")).toBe(true);
    });

    it("returns structured scan result content", async () => {
      const evidence = await collector.collectPipelineEvidence();
      for (const [, content] of evidence) {
        expect(content.length).toBeGreaterThan(20);
      }
    });
  });

  describe("collectEvidence", () => {
    it("collects evidence from mixed source types", async () => {
      const sources: EvidenceSource[] = [
        {
          type: "opa-policy",
          name: "test-policy",
          description: "Test OPA policy",
          reference: "policies/opa/test.rego",
        },
        {
          type: "helm-config",
          name: "test-chart",
          description: "Test Helm config",
          reference: "charts/test/values.yaml",
        },
        {
          type: "manual",
          name: "test-manual",
          description: "Manual test evidence",
          reference: "docs/test.md",
        },
      ];
      const evidence = await collector.collectEvidence(sources);
      expect(evidence.size).toBeGreaterThanOrEqual(3);
    });

    it("collects single OPA source", async () => {
      const sources: EvidenceSource[] = [
        {
          type: "opa-policy",
          name: "test",
          description: "Test",
          reference: "policies/test.rego",
        },
      ];
      const evidence = await collector.collectEvidence(sources);
      expect(evidence.size).toBeGreaterThan(0);
    });

    it("handles operator-crd source type", async () => {
      const sources: EvidenceSource[] = [
        {
          type: "operator-crd",
          name: "accessrequests.forge.dev",
          description: "AccessRequest CRD",
          reference: "operator/crd/accessrequest.yaml",
        },
      ];
      const evidence = await collector.collectEvidence(sources);
      expect(evidence.size).toBe(1);
      const value = evidence.get("operator-crd:accessrequests.forge.dev");
      expect(value).toContain("CRD reference");
    });

    it("handles kubernetes-resource source type", async () => {
      const sources: EvidenceSource[] = [
        {
          type: "kubernetes-resource",
          name: "namespace/forge-platform",
          description: "Forge platform namespace",
          reference: "kubectl get namespace forge-platform",
        },
      ];
      const evidence = await collector.collectEvidence(sources);
      expect(evidence.size).toBe(1);
      const value = evidence.get("k8s:namespace/forge-platform");
      expect(value).toContain("K8s resource");
    });
  });
});
