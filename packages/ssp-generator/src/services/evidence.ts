import { EvidenceSource } from "../types.js";

/**
 * Collects evidence artifacts from Forge platform sources to support
 * SSP control assertions.
 *
 * In this initial implementation, evidence is collected from local file
 * references and mock data. Future versions will query live clusters,
 * OPA APIs, and pipeline artifact stores.
 */
export class EvidenceCollector {
  /**
   * Collect evidence from a list of specified sources.
   * Returns a map of source name -> evidence content (or reference path).
   */
  async collectEvidence(
    sources: EvidenceSource[]
  ): Promise<Map<string, string>> {
    const results = new Map<string, string>();

    for (const source of sources) {
      switch (source.type) {
        case "opa-policy": {
          const opaResults = await this.collectOpaEvidence();
          for (const [key, val] of opaResults) {
            results.set(key, val);
          }
          break;
        }
        case "helm-config": {
          const helmResults = await this.collectHelmEvidence();
          for (const [key, val] of helmResults) {
            results.set(key, val);
          }
          break;
        }
        case "pipeline-scan": {
          const pipelineResults = await this.collectPipelineEvidence();
          for (const [key, val] of pipelineResults) {
            results.set(key, val);
          }
          break;
        }
        case "operator-crd": {
          results.set(
            `operator-crd:${source.name}`,
            `CRD reference: ${source.reference} — apply "kubectl get crd ${source.name}" to inspect`
          );
          break;
        }
        case "kubernetes-resource": {
          results.set(
            `k8s:${source.name}`,
            `K8s resource: ${source.reference} — apply "kubectl get ${source.name}" to inspect`
          );
          break;
        }
        case "manual": {
          results.set(
            `manual:${source.name}`,
            `Manual evidence: ${source.description} (${source.reference})`
          );
          break;
        }
        default:
          results.set(
            `unknown:${source.name}`,
            `Unknown source type: ${source.type}`
          );
      }
    }

    return results;
  }

  /**
   * Collect evidence from OPA/Gatekeeper policies.
   * Returns mock policy content demonstrating the structure.
   */
  async collectOpaEvidence(): Promise<Map<string, string>> {
    const evidence = new Map<string, string>();

    evidence.set(
      "opa:no-privileged-containers",
      `package kubernetes.validators

violation[{"msg": msg}] {
  container := input.request.object.spec.containers[_]
  container.securityContext.privileged == true
  msg := sprintf("Container '%s' is privileged", [container.name])
}`
    );

    evidence.set(
      "opa:readonly-rootfs",
      `package kubernetes.validators

violation[{"msg": msg}] {
  container := input.request.object.spec.containers[_]
  not container.securityContext.readOnlyRootFilesystem == true
  msg := sprintf("Container '%s' does not have readOnlyRootFilesystem", [container.name])
}`
    );

    evidence.set(
      "opa:resource-limits",
      `package kubernetes.validators

violation[{"msg": msg}] {
  container := input.request.object.spec.containers[_]
  not container.resources.limits
  msg := sprintf("Container '%s' has no resource limits", [container.name])
}`
    );

    evidence.set(
      "opa:abac-policy",
      `package forge.abac

default allow = false

allow {
  input.user.clearance_level >= input.resource.required_clearance
  input.user.team == input.resource.owner_team
}`
    );

    return evidence;
  }

  /**
   * Collect evidence from Helm chart configurations.
   * Returns mock YAML snippets demonstrating key security configurations.
   */
  async collectHelmEvidence(): Promise<Map<string, string>> {
    const evidence = new Map<string, string>();

    evidence.set(
      "helm:network-policy",
      `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: {{ .Release.Name }}-default-deny
spec:
  podSelector: {}
  policyTypes:
    - Ingress
    - Egress
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: {{ .Release.Name }}-allow-ingress
spec:
  podSelector:
    matchLabels:
      app.kubernetes.io/component: gateway
  ingress:
    - from:
        - namespaceSelector: {}`
    );

    evidence.set(
      "helm:tls-config",
      `apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: {{ .Release.Name }}-tls
spec:
  secretName: {{ .Release.Name }}-tls-secret
  duration: 2160h
  renewBefore: 360h
  issuerRef:
    name: vault-pki-issuer
    kind: ClusterIssuer
  dnsNames:
    - {{ .Values.domain }}`
    );

    evidence.set(
      "helm:pod-security",
      `apiVersion: v1
kind: Namespace
metadata:
  name: {{ .Release.Namespace }}
  labels:
    pod-security.kubernetes.io/enforce: restricted
    pod-security.kubernetes.io/enforce-version: latest`
    );

    evidence.set(
      "helm:rbac",
      `apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: {{ .Release.Name }}-developer
rules:
  - apiGroups: [""]
    resources: ["pods", "services", "configmaps"]
    verbs: ["get", "list", "watch"]
  - apiGroups: ["forge.dev"]
    resources: ["appmanifests"]
    verbs: ["get", "list", "watch", "create", "update"]`
    );

    return evidence;
  }

  /**
   * Collect evidence from CI/CD pipeline scan results.
   * Returns mock scan summaries demonstrating the data format.
   */
  async collectPipelineEvidence(): Promise<Map<string, string>> {
    const evidence = new Map<string, string>();

    evidence.set(
      "pipeline:trivy-scan",
      `Trivy Scan Result
==================
Target: forge-api:latest
Type: container image
Vulnerabilities: 0 (CRITICAL: 0, HIGH: 0, MEDIUM: 2, LOW: 5)
Status: PASSED (threshold: 0 critical, 0 high)`
    );

    evidence.set(
      "pipeline:sbom",
      `SPDX SBOM Summary
==================
Document Name: forge-platform-2.1.0
Packages: 128
Relationships: 256
License Info: Apache-2.0, MIT, BSD-3-Clause
Verification: SHA256 checksums verified for all packages`
    );

    evidence.set(
      "pipeline:cosign-signature",
      `Cosign Signature Verification
============================
Image: forge-api@sha256:a1b2c3d4e5f6...
Signature: EXISTS
Certificate: fulcio-issued
Identity: devops@forge.dev
Issuer: https://accounts.google.com
Status: VERIFIED`
    );

    evidence.set(
      "pipeline:model-scan",
      `Model Scan Result
=================
Model: llama-3-8b-instruct
Source: huggingface/meta-llama
Hash: sha256:abc123...
Vulnerabilities: 0
Malware: CLEAN
Supply-chain risk: LOW
Provenance: VERIFIED`
    );

    return evidence;
  }
}
