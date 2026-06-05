import { NIST_800_53_CONTROLS } from "@forge/shared/constants";
import type { ControlImplementation } from "@forge/shared/constants";
import { ControlMapping } from "../types.js";

const impactLevelStatusMap: Record<
  string,
  "implemented" | "partial" | "planned"
> = {
  low: "partial",
  moderate: "implemented",
  high: "implemented",
};

/**
 * Returns the default implementation status for a given impact level.
 * Low gets "partial" (basic coverage), moderate/high get "implemented".
 */
function defaultStatus(
  impactLevel: string
): "implemented" | "partial" | "planned" {
  return impactLevelStatusMap[impactLevel] ?? "planned";
}

/**
 * Returns a list of evidence-source strings for a control based on
 * the Forge platform's capabilities.
 */
function getEvidenceSources(controlId: string): string[] {
  const evidence: Record<string, string[]> = {
    "AC-2": [
      "operator/crd/accessrequest.yaml",
      "policies/opa/access-control/",
      "charts/forge-platform/templates/rbac.yaml",
    ],
    "AC-3": [
      "policies/opa/abac/",
      "packages/gateway-api/src/middleware/abac.ts",
      "charts/forge-platform/templates/abac-config.yaml",
    ],
    "AC-4": [
      "policies/network/isolated-namespace.yaml",
      "charts/forge-platform/templates/network-policy.yaml",
    ],
    "AC-6": [
      "charts/forge-platform/templates/rbac.yaml",
      "policies/opa/access-control/privilege-check.rego",
    ],
    "AC-7": [
      "packages/gateway-api/src/middleware/rate-limit.ts",
      "charts/forge-platform/templates/rate-limit-config.yaml",
    ],
    "AU-2": [
      "packages/model-proxy/src/services/audit-log.ts",
      "packages/shared/src/types/audit.ts",
      "database/migrations/001_audit_log.sql",
    ],
    "AU-3": [
      "packages/model-proxy/src/services/audit-log.ts",
      "packages/gateway-api/src/middleware/request-logger.ts",
    ],
    "AU-6": [
      "charts/forge-platform/templates/siem-config.yaml",
      "packages/gateway-api/src/services/compliance-monitor.ts",
    ],
    "AU-12": [
      "packages/model-proxy/src/services/audit-log.ts",
      "packages/gateway-api/src/middleware/request-logger.ts",
    ],
    "CM-2": [
      "charts/forge-platform/",
      "pipeline/stages/02-validate/validate-forge-yaml.sh",
      "packages/shared/src/schemas/forge-config-schema.ts",
    ],
    "CM-3": [
      "pipeline/",
      "operator/crd/appmanifest.yaml",
      ".github/workflows/",
    ],
    "CM-6": [
      "policies/opa/pod-security/",
      "charts/forge-platform/templates/pod-security.yaml",
    ],
    "CM-8": [
      "pipeline/stages/04-sbom/generate-sbom.sh",
      "pipeline/stages/05-scan/trivy-scan.sh",
    ],
    "IA-2": [
      "packages/gateway-api/src/middleware/auth.ts",
      "packages/model-proxy/src/middleware/oidc.ts",
      "charts/forge-platform/templates/oidc-config.yaml",
    ],
    "IA-5": [
      "charts/vault/",
      "operator/crd/secretrequest.yaml",
      "operator/src/controllers/secretrequest-controller.ts",
    ],
    "IR-4": [
      "policies/opa/alert-rules/",
      "charts/forge-platform/templates/prometheus-rules.yaml",
    ],
    "RA-3": [
      "packages/gateway-api/src/services/risk-scorer.ts",
      "packages/shared/src/constants/classifications.ts",
    ],
    "RA-5": [
      "pipeline/stages/05-scan/trivy-scan.sh",
      "pipeline/stages/05-scan/model-scan.sh",
    ],
    "SC-7": [
      "policies/network/default-deny.yaml",
      "charts/forge-platform/templates/network-policy.yaml",
      "charts/forge-platform/templates/istio-config.yaml",
    ],
    "SC-8": [
      "charts/forge-platform/templates/tls-certificate.yaml",
      "charts/vault/templates/vault-pki-config.yaml",
    ],
    "SC-12": [
      "charts/vault/templates/vault-transit-config.yaml",
      "operator/crd/secretrequest.yaml",
    ],
    "SC-13": [
      "packages/model-proxy/src/crypto/hash.ts",
      "charts/vault/templates/vault-transit-config.yaml",
    ],
    "SC-28": [
      "charts/postgres/templates/persistentvolumeclaim.yaml",
      "charts/forge-platform/templates/volume-encryption.yaml",
    ],
    "SI-4": [
      "charts/forge-platform/templates/prometheus.yaml",
      "charts/forge-platform/templates/grafana.yaml",
      "packages/model-proxy/src/services/audit-log.ts",
    ],
    "SI-7": [
      "pipeline/stages/03-sign/cosign-sign.sh",
      "pipeline/stages/04-sbom/generate-sbom.sh",
      "packages/model-proxy/src/crypto/hash.ts",
    ],
    "SI-12": [
      "database/migrations/002_retention_policies.sql",
      "packages/gateway-api/src/services/data-retention.ts",
    ],
  };
  return evidence[controlId] ?? [];
}

/**
 * Returns the responsible party / role for a given control.
 */
function getResponsibleParty(controlId: string): string {
  const family = controlId.split("-")[0]!;
  const familyMap: Record<string, string> = {
    AC: "Platform Team / Security Engineering",
    AU: "Platform Team / DevOps",
    CM: "Platform Team / DevOps",
    IA: "Security Engineering",
    IR: "Security Operations",
    RA: "Security Engineering",
    SC: "Platform Team / Infrastructure",
    SI: "Platform Team / DevOps",
  };
  return familyMap[family] ?? "Platform Team";
}

/**
 * Returns a description of how Forge implements the given control.
 * Falls back to the shared library's description.
 */
function getImplementation(
  controlId: string,
  ctrl: ControlImplementation
): string {
  const specifics: Record<string, string> = {
    "AC-2":
      "User accounts provisioned via OIDC/SAML SSO. JIT access granted through " +
      "AccessRequest CRD with automated approval workflows. K8s RBAC roles are " +
      "assigned based on group membership. De-provisioning occurs automatically " +
      "when SSO sessions expire or group membership changes.",
    "AC-3":
      "All API requests pass through the ABAC engine in gateway-api. Decisions " +
      "are made based on user attributes (role, clearance, team), resource " +
      "attributes (classification, environment), and context (time, location). " +
      "Default deny is enforced at the OPA level for all Kubernetes resources.",
    "AC-4":
      "Network policies (CiliumNetworkPolicy / Kubernetes NetworkPolicy) " +
      "enforce information flow control between namespaces and services. " +
      "Egress is restricted to approved destinations only. Service mesh " +
      "(Istio) provides additional layer-7 traffic management.",
    "AC-6":
      "RBAC roles follow least-privilege principles. Platform-level roles " +
      "(admin, operator, developer, viewer) are predefined with minimum " +
      "required permissions. Privilege escalation requires multi-party approval.",
    "AC-7":
      "Rate limiting is applied to authentication endpoints (5 attempts/min). " +
      "Account lockout is triggered after 10 failed attempts within 15 minutes. " +
      "Lockout duration is 30 minutes or until administrative unlock.",
    "AU-2":
      "Audit events are generated for all model proxy requests, gateway API " +
      "calls, operator Kubernetes events, and policy evaluation results. " +
      "Events are stored in PostgreSQL with structured JSON payloads and " +
      "enforced via pgaudit extension.",
    "AU-3":
      "Audit records include: timestamp (RFC 3339), user ID, action performed, " +
      "resource identifier, outcome (success/failure), source IP address, and " +
      "session ID. Records are immutable and append-only.",
    "AU-6":
      "Audit logs are shipped to SIEM via structured JSON log shipping. " +
      "Pre-built Grafana dashboards provide compliance reporting. " +
      "Automated alerts on anomalous patterns or policy violations.",
    "AU-12":
      "Automatic audit event generation is configured for all gateway requests, " +
      "deployment actions, policy evaluations, model invocations, and secret " +
      "accesses. Generation is always-on and cannot be disabled by non-admin users.",
    "CM-2":
      "All deployments are built from version-controlled forge.yaml manifests " +
      "stored in Git. Helm charts provide the baseline configuration for the " +
      "platform itself. Drift detection runs periodically via the operator.",
    "CM-3":
      "Changes to forge.yaml, model registries, and platform policies require " +
      "pull request approval from authorized reviewers. All changes run through " +
      "the CI/CD pipeline which validates, scans, and tests before deployment.",
    "CM-6":
      "Secure configuration settings are enforced at the platform level. " +
      "Pod Security Standards (restricted profile) are applied via OPA/Gatekeeper. " +
      "Container resource limits and security contexts are required.",
    "CM-8":
      "All deployed container images, models, and dependencies are cataloged " +
      "with SBOM generation at build time. Component inventory is stored in " +
      "PostgreSQL and exposed via the gateway API for audit purposes.",
    "IA-2":
      "SSO/OIDC-based authentication is required for all human users accessing " +
      "the platform. Service accounts use Kubernetes ServiceAccount tokens. " +
      "MFA is enforced for production and staging environments. Token verification " +
      "uses the jose library for RS256/RS384 JWT validation.",
    "IA-5":
      "All secrets (API keys, database credentials, model access tokens) are " +
      "managed through HashiCorp Vault with automatic rotation policies. " +
      "No hard-coded credentials exist in container images, configuration files, " +
      "or source code. SecretRequest CRD enables developers to request secrets.",
    "IR-4":
      "Automated alerting is configured for: policy violations, deployment " +
      "failures, anomalous model output patterns, unauthorized access attempts, " +
      "and resource exhaustion. Alerts route to PagerDuty and Slack.",
    "RA-3":
      "Risk scoring is calculated based on: impact level (low/moderate/high), " +
      "data classification (public/internal/confidential/restricted), model " +
      "provenance, and dependency vulnerability scores. Risk assessments are " +
      "re-run on each deployment.",
    "RA-5":
      "Container images are scanned for CVEs at build time using Trivy and " +
      "at runtime using the same scanner. Model files are scanned for " +
      "supply-chain risks including known malicious models. Scan results are " +
      "stored and trended over time.",
    "SC-7":
      "Service mesh (Istio) with mTLS provides secure service-to-service " +
      "communication. Ingress gateway terminates external TLS. Network policies " +
      "create a secure perimeter per namespace. Egress is restricted to approved " +
      "external endpoints only.",
    "SC-8":
      "TLS 1.3 is enforced for all ingress traffic via cert-manager and Let's " +
      "Encrypt or internal CA. mTLS is used for inter-service communication " +
      "within the mesh. HSTS headers are applied at the gateway.",
    "SC-12":
      "All encryption keys are managed through HashiCorp Vault Transit engine. " +
      "Key rotation occurs automatically at configurable intervals (default 90 days). " +
      "Key types include AES-256-GCM for data encryption and Ed25519 for signing.",
    "SC-13":
      "FIPS 140-2/3 validated cryptographic modules are used for all encryption " +
      "operations. AES-256-GCM for data at rest, ChaCha20-Poly1305 for TLS, " +
      "SHA-256/384 for hashing, and Ed25519 for digital signatures.",
    "SC-28":
      "Volume encryption is provided via CSI drivers (e.g., EBS encryption for " +
      "AWS, Azure Disk Encryption). Database-level encryption is applied for " +
      "fields classified as CUI and above. Encryption keys are managed by Vault.",
    "SI-4":
      "Prometheus monitors all platform services with pre-built Grafana " +
      "dashboards. Model I/O audit logging captures all prompts and completions. " +
      "Anomaly detection alerts on unusual patterns in throughput, latency, or " +
      "model output.",
    "SI-7":
      "All container images are signed with cosign and signatures are verified " +
      "before deployment. SBOMs are generated for every build and stored for " +
      "audit. Downloaded models have SHA-256 hashes verified before loading.",
    "SI-12":
      "Data retention policies are enforced via pg_cron scheduled jobs. " +
      "Audit logs are retained for 1 year (production) / 90 days (non-production). " +
      "Right-to-be-forgotten workflows are implemented for PII data deletion.",
  };
  return specifics[controlId] ?? ctrl.implementation;
}

/**
 * Returns any notes about the control's implementation status.
 */
function getNotes(
  controlId: string,
  _impactLevel: string
): string {
  const plannedNotes: Record<string, string> = {
    "SC-28": "Volume encryption requires CSI driver configuration per cloud provider.",
    "SI-12": "Retention policy enforcement via pg_cron is in staging validation.",
  };
  return plannedNotes[controlId] ?? "";
}

/**
 * Generate a full set of control mappings for the given impact level.
 * Uses the NIST 800-53 control definitions from @forge/shared and maps
 * each to Forge platform-specific evidence, responsible parties, and status.
 */
export function generateControlMapping(
  impactLevel: string
): ControlMapping[] {
  const now = new Date().toISOString().split("T")[0]!;
  const status = defaultStatus(impactLevel);

  return Object.entries(NIST_800_53_CONTROLS).map(([id, ctrl]) => {
    const family = ctrl.family ?? id.split("-")[0] ?? "General";

    return {
      controlId: id,
      controlName: ctrl.title,
      family,
      implementation: getImplementation(id, ctrl),
      evidenceSources: getEvidenceSources(id),
      status:
        impactLevel === "low" && status === "implemented"
          ? "partial"
          : status,
      responsibleParty: getResponsibleParty(id),
      lastAssessed: now,
      notes: getNotes(id, impactLevel),
    };
  });
}
