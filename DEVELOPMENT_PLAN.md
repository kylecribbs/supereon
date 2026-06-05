# SecureAI Forge — Development Plan

## Overview

A phased, 8-week development plan to build the SecureAI Forge platform. Each phase produces working, testable artifacts.

---

## Technology Stack

| Component | Technology | Runtime |
|-----------|-----------|---------|
| Forge CLI | TypeScript (Node.js) | Node 22 LTS |
| Model Proxy | TypeScript (Node.js) | Node 22 LTS |
| Gateway API | TypeScript (Node.js) | Node 22 LTS |
| SSP Generator | TypeScript (Node.js) | Node 22 LTS |
| VS Code Extension | TypeScript | Node 22 LTS |
| K8s Operator | Go | Go 1.23 |
| Shared Libraries | TypeScript | Node 22 LTS |
| Package Manager | pnpm (workspaces) | — |
| Container Runtime | Docker + BuildKit | — |
| K8s Packaging | Helm 3 | — |

---

## Monorepo Structure

```
SecureAI/
├── DEVELOPMENT_PLAN.md          # This file
├── README.md
├── package.json                 # Root workspace config
├── pnpm-workspace.yaml          # Workspace definition
├── tsconfig.base.json           # Shared TypeScript config
├── .github/
│   └── workflows/
│       ├── ci.yml               # Main CI pipeline
│       ├── release.yml          # Release pipeline
│       └── security-scan.yml    # Security scanning
├── packages/
│   ├── shared/                  # @forge/shared — types, constants, utilities
│   ├── cli/                     # @forge/cli — Forge CLI tool
│   ├── model-proxy/             # @forge/model-proxy — AI model proxy service
│   ├── gateway-api/             # @forge/gateway-api — Platform API gateway
│   ├── ssp-generator/           # @forge/ssp-generator — SSP document generator
│   └── vscode-extension/        # @forge/vscode-extension — VS Code integration
├── operator/                    # Go K8s operator (separate Go module)
│   ├── api/v1/                  # CRD type definitions
│   ├── internal/controller/     # Controller logic
│   ├── cmd/                     # Entry points
│   └── go.mod
├── charts/
│   ├── forge-platform/          # Umbrella chart
│   ├── postgres/                # PostgreSQL 17 + extensions
│   ├── model-proxy/             # Model proxy deployment
│   ├── gateway-api/             # Gateway API deployment
│   ├── opa-policies/            # OPA Gatekeeper constraints
│   ├── monitoring/              # Prometheus + Grafana
│   ├── registry/                # Harbor + Notary
│   └── dev-container/           # Dev container deployment
├── policies/                    # OPA Rego policies
│   ├── admission/               # Admission control policies
│   ├── abac/                    # ABAC policies
│   └── data-classification/     # Data handling policies
├── environments/                # Environment templates
│   ├── dev/                     # Development environment
│   ├── staging/                 # Staging environment
│   └── production/              # Production environment
├── dev-container/               # Dev container image
│   ├── Dockerfile
│   └── configs/
├── pipeline/                    # CI/CD templates
│   ├── templates/               # Reusable pipeline templates
│   └── configs/                 # Pipeline configuration
└── docs/                        # Documentation
    ├── architecture/
    ├── getting-started/
    └── reference/
```

---

## Phase 1: Foundation (Weeks 1–2)

**Goal:** Working monorepo with CLI, shared types, and basic infrastructure that can initialize a project and deploy to a dev cluster.

### Week 1: Core Infrastructure

| Day | Task | Deliverable |
|-----|------|-------------|
| 1 | Monorepo setup | pnpm workspaces, tsconfig, ESLint, Prettier, .github/CI |
| 1 | `@forge/shared` package | Types (ForgeConfig, ModelRegistry, DeploymentSpec, ABACPolicy, DataClassification), constants, validation utilities |
| 2-3 | `@forge/cli` — core commands | `forge init`, `forge build`, `forge deploy --env dev`, `forge shell` |
| 2-3 | `@forge/cli` — project scaffolding | App templates (FastAPI/Node.js), forge.yaml generation, manifest generation |
| 4-5 | Go operator scaffold | CRDs (App, ModelRegistry, SecretRequest, ApprovalRequest), basic controller skeleton, Makefile |

### Week 2: Model Proxy + Gateway API

| Day | Task | Deliverable |
|-----|------|-------------|
| 1-2 | `@forge/model-proxy` — core | HTTP server, model registry loader, request routing, OpenAI/Anthropic/Ollama provider adapters |
| 2-3 | `@forge/model-proxy` — features | Rate limiting (per-app, per-model), request logging, cost tracking, credential injection from Vault/Sealed Secrets |
| 3-4 | `@forge/gateway-api` — core | REST endpoints: `/gateway/deploy`, `/gateway/status`, `/gateway/permissions`, `/gateway/abac-check`, `/gateway/models` |
| 4-5 | Helm charts — core | `postgres/` (with pgvector, pgmq, pg_cron, pgaudit, pgcrypto), `model-proxy/`, `gateway-api/` |
| 5 | Dev environment template | `environments/dev/` Kustomize overlay with all shared services |

**Phase 1 Exit Criteria:**
- [ ] `forge init my-app` creates a working project scaffold
- [ ] `forge build` produces a Docker image from an approved base image
- [ ] Model proxy can route requests to Ollama (local) and OpenAI
- [ ] Gateway API responds to deploy/status/permissions endpoints
- [ ] PostgreSQL Helm chart installs with all required extensions
- [ ] `forge deploy --env dev` deploys to a k3d/kind dev cluster
- [ ] CI pipeline runs lint, test, build on all packages
- [ ] All TypeScript packages compile with zero errors

---

## Phase 2: Security & Policy (Weeks 3–4)

**Goal:** Full policy enforcement, ABAC, secret management, and pipeline automation.

### Week 3: Policy Engine & Identity

| Day | Task | Deliverable |
|-----|------|-------------|
| 1-2 | OPA policy library | Admission policies (pod security, resource limits, approved images), ABAC policies (clearance, department, MFA), data classification policies |
| 2-3 | Identity integration | OIDC/SAML middleware in gateway, SSO claim extraction, RBAC role mapping from SSO groups |
| 3-4 | `@forge/cli` — identity commands | `forge login` (SSO auth flow), `forge access request`, `forge access list`, `forge check` (ABAC pre-check) |
| 4-5 | Secret management | Vault integration in operator, Sealed Secrets fallback, `forge secrets mount/generate`, automatic secret injection |

### Week 4: Pipeline & Guardrails

| Day | Task | Deliverable |
|-----|------|-------------|
| 1-2 | CI/CD pipeline templates | Build → Scan → Sign → Deploy stages, Trivy/Grype integration, SBOM generation (Syft), image signing (cosign) |
| 2-3 | Model proxy guardrails | PII pattern detection, prompt injection defense, output validation, data exfiltration prevention |
| 3-4 | `@forge/cli` — promote & compliance | `forge promote --to staging/production`, `forge compliance status`, pipeline trigger via CLI |
| 4-5 | Staging/Production templates | `environments/staging/`, `environments/production/` with hardened configs, strict policies |

**Phase 2 Exit Criteria:**
- [ ] OPA blocks non-compliant deployments in staging/prod
- [ ] ABAC evaluates SSO claims at admission and gateway
- [ ] JIT access request/approval flow works end-to-end
- [ ] Pipeline produces SBOM, scan report, signed image
- [ ] Model proxy detects and flags PII in inputs/outputs
- [ ] `forge promote --to staging` triggers full pipeline
- [ ] Staging environment enforces scan gates (block critical/high CVEs)

---

## Phase 3: Developer Experience (Weeks 5–6)

**Goal:** Polished DX with dev containers, VS Code extension, database tooling, and environment parity.

### Week 5: Dev Container & Database

| Day | Task | Deliverable |
|-----|------|-------------|
| 1-2 | Dev container image | Dockerfile with Node 22, Go 1.23, Python 3.12, kubectl, helm, psql, forge CLI, trivy |
| 2-3 | `@forge/cli` — database commands | `forge db` (psql shell), `forge db encrypt-column`, `forge db migrate`, pgcrypto integration |
| 3-4 | `@forge/cli` — secrets & install | `forge install` with approved registry lookup, approval request flow, `forge secrets list/rotate` |
| 4-5 | Model proxy — advanced features | Response caching, fallback routing, model integrity verification (SHA256), fine-tuned model support |

### Week 6: VS Code Extension & Documentation

| Day | Task | Deliverable |
|-----|------|-------------|
| 1-2 | VS Code extension — core | `forge init` command palette, app scaffolding wizard, forge.yaml schema validation |
| 2-3 | VS Code extension — features | Approval status hover, violation warnings in manifests, compliance dashboard panel, model browser |
| 3-4 | Documentation | Getting started guide, architecture overview, CLI reference, API reference, deployment guide |
| 4-5 | Integration testing | End-to-end test: init → build → deploy → promote → compliance, all three environments |

**Phase 3 Exit Criteria:**
- [ ] Dev container starts in < 10 seconds
- [ ] `forge db` connects to app database without credentials
- [ ] `forge install langchain` checks registry and installs or requests approval
- [ ] VS Code extension shows compliance status for open project
- [ ] Model proxy caches responses and falls back to secondary model
- [ ] Full end-to-end test passes across dev → staging → production promotion

---

## Phase 4: Compliance & Hardening (Weeks 7–8)

**Goal:** SSP generation, continuous compliance monitoring, production hardening, and polish.

### Week 7: SSP Generator & Compliance

| Day | Task | Deliverable |
|-----|------|-------------|
| 1-2 | `@forge/ssp-generator` | NIST 800-53 control mapping, SSP template generation, POAM generation, ATO package assembly |
| 2-3 | `@forge/cli` — ssp commands | `forge ssp generate --impact moderate`, `forge ssp status`, control evidence collection |
| 3-4 | Compliance dashboard | Continuous control monitoring, drift detection, compliance status API endpoint |
| 4-5 | Audit log management | pgaudit integration, log aggregation, audit log export, 7-year retention configuration |

### Week 8: Hardening & Release

| Day | Task | Deliverable |
|-----|------|-------------|
| 1-2 | Production hardening | Strict network policies, default-deny, pod security standards (restricted), egress filtering, DNS filtering |
| 2-3 | Performance tuning | PgBouncer connection pooling, PostgreSQL tuning per environment, model proxy P99 < 500ms |
| 3-4 | Security review | Code review, dependency audit, penetration test prep, SBOM verification |
| 4-5 | Release preparation | Version tagging, changelog, release notes, Helm chart versioning, container image tagging |

**Phase 4 Exit Criteria:**
- [ ] `forge ssp generate` produces a draft SSP document
- [ ] NIST 800-53 controls are mapped and evidenced
- [ ] Production environment passes all strict policy checks
- [ ] Model proxy P99 latency < 500ms (internal)
- [ ] All critical/high CVEs blocked in pipeline
- [ ] Audit logs retained for 7 years with export capability
- [ ] Full platform deploys cleanly to a production-grade cluster

---

## Component Dependency Graph

```
@forge/shared ←── @forge/cli
                ←── @forge/model-proxy
                ←── @forge/gateway-api
                ←── @forge/ssp-generator
                ←── @forge/vscode-extension

@forge/gateway-api ←── @forge/cli (HTTP client)
@forge/model-proxy ←── @forge/gateway-api (model listing)

Go Operator ←── CRDs (depends on Helm charts for deployment)
Helm Charts ←── Docker images (built from packages/)
```

## Build Order

1. `@forge/shared` — types first, everything depends on this
2. `@forge/model-proxy` — independent service
3. `@forge/gateway-api` — independent service
4. `@forge/cli` — depends on shared + gateway-api client
5. Go operator — independent, parallel with #4
6. Helm charts — depend on Docker images from #2-4
7. `@forge/ssp-generator` — can be parallel with #6
8. `@forge/vscode-extension` — last, depends on everything
9. Dev container — aggregates forge CLI binary
10. Environment templates — aggregate everything

## Testing Strategy

| Level | Tool | What |
|-------|------|------|
| Unit | vitest (Node), go test (Go) | Individual functions, providers, policy evaluation |
| Integration | vitest + testcontainers | Service-to-service, database queries |
| E2E | k3d/kind + playwright | Full deploy pipeline, CLI commands |
| Security | trivy, grype | Image scanning, SBOM validation |
| Policy | OPA test | Rego policy unit tests |

## Release Strategy

- **Semantic versioning** for all packages (e.g., `@forge/cli@0.1.0`)
- **Helm chart versioning** follows semver (chart version = app version)
- **Container images** tagged with `{package}-{version}` (e.g., `forge/model-proxy:0.1.0`)
- **Go operator** uses Go module versioning + container image tags
- **Changesets** for managing cross-package version bumps
