/**
 * Implementation status of a NIST 800-53 control within Forge.
 */
export interface ControlImplementation {
  /** Human-readable title of the control. */
  title: string;
  /** Short description of how Forge implements this control. */
  implementation: string;
  /** NIST 800-53 control family. */
  family: string;
}

/**
 * NIST 800-53 control IDs mapped to their Forge implementation details.
 *
 * This is not an exhaustive list; it covers controls most relevant to
 * an AI application deployment platform.
 */
export const NIST_800_53_CONTROLS: Record<string, ControlImplementation> = {
  "AC-2": {
    title: "Account Management",
    implementation: "Managed via platform RBAC with automated provisioning and de-provisioning through SSO integration.",
    family: "AC",
  },
  "AC-3": {
    title: "Access Enforcement",
    implementation: "ABAC engine enforces attribute-based access decisions on every API request. Default deny.",
    family: "AC",
  },
  "AC-4": {
    title: "Information Flow Enforcement",
    implementation: "Network policies (CiliumNetworkPolicy) enforce ingress/egress rules based on app labels and classifications.",
    family: "AC",
  },
  "AC-6": {
    title: "Least Privilege",
    implementation: "Role-based access with minimum required permissions. Privilege escalation requires MFA and approval.",
    family: "AC",
  },
  "AC-7": {
    title: "Unsuccessful Logon Attempts",
    implementation: "Rate limiting on auth endpoints. Account lockout after configurable failed attempts threshold.",
    family: "AC",
  },
  "AU-2": {
    title: "Audit Events",
    implementation: "All deployments, access changes, secret access, and policy mutations are logged to the audit trail.",
    family: "AU",
  },
  "AU-3": {
    title: "Content of Audit Records",
    implementation: "Audit records include timestamp, user ID, action, resource, outcome, and source IP.",
    family: "AU",
  },
  "AU-6": {
    title: "Audit Review, Analysis, and Reporting",
    implementation: "Integrated with SIEM via structured JSON log shipping. Dashboards for compliance reporting.",
    family: "AU",
  },
  "AU-12": {
    title: "Audit Generation",
    implementation: "Automatic audit event generation for all gateway requests, deployment actions, and policy evaluations.",
    family: "AU",
  },
  "CM-2": {
    title: "Baseline Configuration",
    implementation: "All deployments are built from version-controlled forge.yaml manifests. Drift detection runs periodically.",
    family: "CM",
  },
  "CM-3": {
    title: "Configuration Change Control",
    implementation: "Changes to forge.yaml, model registries, and policies require PR approval and run through the pipeline.",
    family: "CM",
  },
  "CM-6": {
    title: "Configuration Settings",
    implementation: "Secure defaults enforced at the platform level. Pod Security Standards and OPA/Gatekeeper policies applied.",
    family: "CM",
  },
  "CM-8": {
    title: "Information System Component Inventory",
    implementation: "All deployed images, models, and dependencies are cataloged with SBOM generation at build time.",
    family: "CM",
  },
  "IA-2": {
    title: "Identification and Authentication",
    implementation: "SSO/OIDC-based authentication required for all users. MFA enforced for production and staging.",
    family: "IA",
  },
  "IA-5": {
    title: "Authenticator Management",
    implementation: "Secrets managed via Vault with automatic rotation. No hard-coded credentials in images or configs.",
    family: "IA",
  },
  "IR-4": {
    title: "Incident Handling",
    implementation: "Automated alerting on policy violations, deployment failures, and anomalous model output patterns.",
    family: "IR",
  },
  "RA-3": {
    title: "Risk Assessment",
    implementation: "Risk scoring based on impact level, data classification, model provenance, and dependency vulnerabilities.",
    family: "RA",
  },
  "RA-5": {
    title: "Vulnerability Scanning",
    implementation: "Container images scanned for CVEs at build time and periodically in runtime. Model scan for supply-chain risks.",
    family: "RA",
  },
  "SC-7": {
    title: "Boundary Protection",
    implementation: "Service mesh (Istio) with mTLS, ingress gateway, and network policies create a secure perimeter per namespace.",
    family: "SC",
  },
  "SC-8": {
    title: "Transmission Confidentiality and Integrity",
    implementation: "TLS enforced for all ingress and inter-service communication via mTLS. HSTS headers applied at the gateway.",
    family: "SC",
  },
  "SC-12": {
    title: "Cryptographic Key Establishment and Management",
    implementation: "All encryption keys managed through Vault transit engine. Automatic key rotation with configurable intervals.",
    family: "SC",
  },
  "SC-13": {
    title: "Cryptographic Protection",
    implementation: "FIPS 140-2/3 validated cryptographic modules used for all encryption operations (AES-256, SHA-256).",
    family: "SC",
  },
  "SC-28": {
    title: "Protection of Information at Rest",
    implementation: "Volume encryption via CSI drivers. Database-level encryption for fields classified CUI and above.",
    family: "SC",
  },
  "SI-4": {
    title: "System Monitoring",
    implementation: "Prometheus + Grafana monitoring for all services. Model I/O audit logging for safety compliance.",
    family: "SI",
  },
  "SI-7": {
    title: "Software, Firmware, and Information Integrity",
    implementation: "Image signing with cosign. SBOM verification. Hash verification for downloaded models.",
    family: "SI",
  },
  "SI-12": {
    title: "Information Handling and Retention",
    implementation: "Retention policies enforced via pg_cron. Right-to-be-forgotten workflows for PII data.",
    family: "SI",
  },
};

/**
 * Returns the control implementation details for a given NIST control ID.
 *
 * @param controlId - The NIST 800-53 control ID (e.g. "AC-2").
 * @returns The control implementation info, or `undefined` if not found.
 */
export function getControl(controlId: string): ControlImplementation | undefined {
  return NIST_800_53_CONTROLS[controlId];
}

/**
 * Lists all NIST 800-53 control IDs currently mapped.
 *
 * @returns An array of control ID strings.
 */
export function listControlIds(): string[] {
  return Object.keys(NIST_800_53_CONTROLS);
}

/**
 * Lists control IDs belonging to a specific family (e.g. "AC").
 *
 * @param family - The two-letter control family prefix.
 * @returns An array of matching control ID strings.
 */
export function listControlsByFamily(family: string): string[] {
  const upper = family.toUpperCase();
  return Object.entries(NIST_800_53_CONTROLS)
    .filter(([, ctrl]) => ctrl.family === upper)
    .map(([id]) => id);
}
