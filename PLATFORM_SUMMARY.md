# SecureAI Forge — Platform Whitepaper Summary

## What Is SecureAI Forge?

SecureAI Forge is a **self-hosted AI application development platform** designed for **regulated environments** (government, healthcare, finance, defense). It enables organizations to build, deploy, and manage AI-powered applications within their own pre-accredited infrastructure — with full audit logging, compliance automation, and zero dependency on external SaaS services.

The platform treats the browser as the IDE. Developers interact with an AI-powered web UI that generates code, manages infrastructure, enforces compliance, and deploys applications through a controlled promotion pipeline (dev → test → production). Every action is logged, every model call is tracked, and every deployment follows policy.

---

## Problem Statement

Organizations in regulated industries face three challenges when adopting AI:

1. **Data sovereignty** — They cannot send data to external AI APIs (OpenAI, Anthropic) without violating compliance requirements (FedRAMP, HIPAA, NIST 800-53).
2. **Auditability** — They must prove who did what, when, and why. Every AI model interaction, every deployment, every access change must be logged and auditable.
3. **Controlled deployment** — They cannot use consumer-grade CI/CD. Promoting code from dev to test to production requires approval gates, environment isolation, and compliance verification at each stage.

Existing tools solve pieces: Kilo Code provides AI-assisted coding, Kubernetes provides infrastructure, OPA provides policy enforcement. But no single platform combines all three in a self-hosted, compliance-first package.

---

## Platform Architecture

SecureAI Forge runs on **Kubernetes** and consists of 7 core components:

```
┌──────────────────────────────────────────────────────────────┐
│                    Forge UI (Web Application)                 │
│        Next.js 15 + React 19 + shadcn/ui + Monaco Editor     │
│                                                               │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────┐    │
│  │Dashboard │ │Workspace │ │Terminal  │ │  AI Chat      │    │
│  │          │ │ Builder  │ │(xterm.js)│ │  Engine       │    │
│  └──────────┘ └──────────┘ └──────────┘ └──────────────┘    │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────┐    │
│  │Pipeline  │ │Compliance│ │Code Editor│ │Sessions      │    │
│  │Designer  │ │Dashboard │ │(Monaco)  │ │(collab view) │    │
│  └──────────┘ └──────────┘ └──────────┘ └──────────────┘    │
│                                                               │
│  Auth: Basic Auth (always) + OIDC/SAML (optional add-on)     │
│  Database: Own PostgreSQL instance                            │
└───────────┬──────────────────────┬───────────────────────────┘
            │                      │
    ┌───────▼──────┐    ┌─────────▼─────────┐
    │  Forked      │    │  Model Proxy      │
    │  OpenCode    │    │  (AI Gateway)     │
    │  (Agent)     │    │                   │
    │  In dev      │    │  OpenAI-compat    │
    │  containers  │    │  /v1/chat         │
    └───────┬──────┘    │  /v1/models       │
            │           │  /v1/embeddings   │
            │           │                   │
            │           │  • Circuit breaker│
            │           │  • Rate limiting  │
            │           │  • Cost tracking  │
            │           │  • Audit logging  │
            │           └────────┬──────────┘
            │                    │
    ┌───────▼────────────────────▼──────────────────────────┐
    │                  Forge Operator (Go)                    │
    │                                                         │
    │  6 Custom Resource Definitions:                         │
    │  • App — defines an application                         │
    │  • ForgeDeployment — deploys container images           │
    │  • ModelRegistry — registers AI models                  │
    │  • SecretRequest — provisions secrets                   │
    │  • ApprovalRequest — approval workflows                 │
    │  • AccessRequest — JIT elevated access                  │
    │                                                         │
    │  Automatically creates: namespaces, ResourceQuotas,     │
    │  NetworkPolicies, Deployments, Services, Secrets        │
    └──────────────────────────┬──────────────────────────────┘
                               │
    ┌──────────────────────────▼──────────────────────────────┐
    │                  Gateway API (Node.js)                   │
    │                                                         │
    │  REST API for: deployments, compliance, access control,  │
    │  model management, audit logs, SSP generation           │
    │  • ABAC policy engine                                   │
    │  • RBAC role mapping                                    │
    │  • OIDC token verification (production)                 │
    └──────────────────────────────────────────────────────────┘
```

---

## Core Components (All Built and Tested)

### 1. Forge Operator (Go)

**Language:** Go (controller-runtime, kubebuilder)
**Lines of code:** ~4,465
**Status:** Built, tested (17 Go tests), containerized, deployed to K8s

A Kubernetes operator that reconciles 6 custom resource types:

| CRD | Purpose |
|-----|---------|
| `App` | Defines an application — language, framework, environment, resources, models, compliance level |
| `ForgeDeployment` | Deploys container images with replicas, environment, port configuration |
| `ModelRegistry` | Registers AI models (name, provider, cost per token, enabled environments) |
| `SecretRequest` | Provisions secrets — opaque, reference, auto-generated, or Vault-managed |
| `ApprovalRequest` | Manages approval workflows for libraries, models, and network egress |
| `AccessRequest` | Manages JIT (just-in-time) elevated access with automatic expiry |

When an `App` CR is created, the operator automatically:
- Creates an isolated K8s namespace (`forge-<app-name>-<env>`)
- Applies ResourceQuotas (CPU, memory limits from the App spec)
- Applies default-deny NetworkPolicies (allows DNS, blocks external egress)
- Sets up RBAC RoleBindings for the app's service account

### 2. Gateway API (TypeScript/Node.js)

**Package:** `@forge/gateway-api`
**Lines of code:** ~7,155 (16 test files)
**Status:** Built, tested, containerized, deployed to K8s

A REST API server that provides programmatic access to the platform:

| Category | Endpoints |
|----------|-----------|
| Deployments | `POST /gateway/deploy`, `GET /gateway/status/:id` |
| Models | `GET /gateway/models` |
| Access | `POST /gateway/request-access`, `GET /gateway/access-requests`, `POST /gateway/access-requests/:id/approve` |
| Libraries | `POST /gateway/libraries/request-approval` |
| Promotion | `POST /gateway/promote` |
| Compliance | `GET /gateway/compliance/:app`, `/status`, `/controls`, `/drift`, `POST /run-checks` |
| SSP | `POST /gateway/ssp/generate` |
| Audit | `GET /gateway/audit/logs`, `GET /gateway/audit/export` |
| Permissions | `GET /gateway/permissions`, `POST /gateway/abac-check` |

Features:
- **ABAC policy engine** — attribute-based access control with configurable policies
- **RBAC role mapping** — IdP groups map to platform roles (viewer, developer, platform-engineer, security-admin)
- **OIDC token verification** — production auth using `jose` library with JWKS
- **Dev mode** — base64-encoded JSON tokens for local development
- **PostgreSQL-backed store** — persistent deployment state, access requests, compliance data
- **Audit logging** — every API call is logged with user identity, action, resource, and result

### 3. Model Proxy (TypeScript/Node.js)

**Package:** `@forge/model-proxy`
**Lines of code:** ~8,766 (12 test files)
**Status:** Built, tested, containerized, deployed to K8s

An OpenAI-compatible AI gateway that sits between applications and AI providers:

| Endpoint | Description |
|----------|-------------|
| `GET /health` | Health check (no auth) |
| `GET /v1/models` | List enabled models |
| `POST /v1/chat/completions` | OpenAI-compatible chat |
| `POST /v1/embeddings` | Generate embeddings |

Features:
- **4 AI providers**: OpenAI, Anthropic, Ollama (self-hosted), AWS Bedrock
- **Circuit breaker** — 5 consecutive failures opens circuit, 30s timeout before retry
- **Fallback routing** — configure backup models for automatic failover
- **Rate limiting** — per service-account per model, token bucket algorithm
- **Cost tracking** — per-account per-model per-day cost accumulation in PostgreSQL
- **Audit logging** — full request/response metadata logged to PostgreSQL
- **SHA-256 model integrity verification** — validates model identity on registration
- **K8s service account auth** — JWT tokens with `kubernetes.io/serviceaccount` claims
- **Environment-based model gating** — models can be enabled/disabled per environment

### 4. Shared Library (TypeScript)

**Package:** `@forge/shared`
**Lines of code:** ~5,854 (11 test files)
**Status:** Complete

Shared types, constants, validation, and utilities used across all packages:
- Type definitions for all CRDs, user claims, deployment configs
- NIST 800-53 control catalog (26 controls across 11 families)
- Validation functions for Forge YAML, model registries, ABAC policies
- Utility functions for K8s name sanitization, version comparison, SHA-256 hashing
- Provider registry (OpenAI, Anthropic, Ollama, AWS Bedrock base URLs and capabilities)
- Role definitions and permission helpers

### 5. CLI (TypeScript/Node.js)

**Package:** `@forge/cli`
**Lines of code:** ~6,422 (19 test files)
**Status:** Built, tested, secondary interface

Command-line interface with 15 commands: `init`, `build`, `deploy`, `promote`, `install`, `shell`, `secrets`, `db`, `compliance`, `ssp`, `access`, `check`, `login`, `logs`, `metrics`, `version`

### 6. SSP Generator (TypeScript)

**Package:** `@forge/ssp-generator`
**Lines of code:** ~1,899 (4 test files)
**Status:** Built, tested

Generates System Security Plans (SSPs) with NIST 800-53 control mapping and Markdown document generation. Produces compliance documentation suitable for FedRAMP/ATO packages.

### 7. Helm Charts (9 charts)

| Chart | Templates | Purpose |
|-------|-----------|---------|
| `postgres` | 7 | PostgreSQL database with pgvector, pgmq, pg_cron, pgaudit extensions |
| `gateway-api` | 6 | Gateway API server deployment |
| `model-proxy` | 5 | Model proxy server deployment |
| `forge-platform` | 2 | Umbrella chart with all sub-chart dependencies |
| `opa-policies` | 10 | OPA Gatekeeper constraint templates and constraints |
| `monitoring` | 9 | Prometheus + Grafana monitoring stack |
| `vault` | 7 | HashiCorp Vault for optional secret management |
| `registry` | 13 | Harbor/Notary container registry |
| `dev-container` | 4 | Development workspace container |

All charts pass `helm lint`.

---

## Current Deployment State

### What's Running on Docker Desktop Kubernetes

The platform has been deployed and smoke-tested on a 2-node Docker Desktop Kubernetes cluster (v1.34.3):

| Component | Namespace | Status |
|-----------|-----------|--------|
| PostgreSQL | shared-services | ✅ Running |
| Forge Operator | forge-system | ✅ Running |
| Gateway API | shared-services | ✅ Running (1/1 Ready) |
| Model Proxy | shared-services | ✅ Running (1/1 Ready) |
| OPA Gatekeeper | gatekeeper-system | ✅ Running |

### Smoke Tests Passed

- **Operator reconciliation**: Created an `App` CR → operator auto-created namespace, ResourceQuota, and NetworkPolicies. Status: `phase: provisioned`, `complianceStatus: low-risk`
- **Gateway API**: All endpoints responding — deploy, status, models, permissions, compliance, access-requests. Auth verified (dev mode + OIDC)
- **Model Proxy**: Health endpoint, model listing, chat completions with K8s SA auth. Circuit breaker and model gating verified

### Test Coverage

- **1,158 TypeScript tests** across 65 test files — all passing
- **17 Go tests** — all passing
- **6 packages build** cleanly with zero TypeScript compilation errors
- **Zero known vulnerabilities** (`pnpm audit` clean)

---

## What's Being Built Next: Forge UI

### Vision

A custom web application that serves as the **primary developer interface** for the SecureAI Forge platform. It combines an AI-powered coding assistant (like Kilo Code) with a visual workspace manager, pipeline designer, and compliance dashboard — all self-hosted and compliance-first.

### Architecture

The Forge UI consists of two parts built in parallel:

**1. Forge Web UI** (`packages/forge-ui/`)
- **Stack**: Next.js 15, React 19, TypeScript, shadcn/ui, Tailwind CSS
- **Components**: Monaco Editor (code), xterm.js (terminal), pipeline designer (drag-and-drop), compliance dashboard
- **Auth**: Basic Auth always available (default admin account for bootstrap), OIDC/SAML as optional add-on — one user model, OIDC is just another login method
- **Database**: Own PostgreSQL instance (separate from platform postgres) for workspaces, users, sessions, activity
- **AI Chat**: Sends requests to model-proxy → routes to configured AI backend

**2. Forked OpenCode** (runs inside workspace containers)
- Forked from the OpenCode project (similar to how Kilo Code was built)
- Runs inside pre-configured development containers with Node.js, git, kubectl, pnpm
- Communicates back to the centralized Forge UI (sessions, files, tool calls)
- Has full platform context baked in: CRD schemas, API reference, constraints, compliance rules

### Key Features

**Workspace Management**
- One workspace per application, each with its own K8s namespace
- Pre-configured dev containers with all build tools
- Persistent volumes for code files
- User roles: owner, editor, viewer
- Real-time co-editing (Yjs/CRDT)

**AI-Powered Development**
- Chat-based AI assistant with full platform context
- Can read/write files, apply CRDs, deploy, run compliance checks, execute terminal commands
- Multiple AI sessions per workspace, visible to all team members
- Interview flow for workspace creation (AI asks questions, generates project scaffold)

**Pipeline Promotion**
- Visual pipeline designer: Init → Build → Scan → Test → Deploy → Verify
- Configurable target clusters per environment (dev → test → prod)
- Platform deployers register clusters and map environments to cluster+namespace
- Supports 1 cluster or 100 clusters — flexible
- Test environments can be cloned from production for realistic validation

**Compliance Dashboard**
- NIST 800-53 control coverage (26 controls across 11 families)
- Configuration drift detection
- System Security Plan (SSP) generation
- Audit log viewer with filters
- Real-time compliance status per application

**Service Catalog**
- PostgreSQL as the default data store
- Services presented as selectable options when creating a workspace
- Extensible catalog — add Redis, Kafka, etc. as the platform grows

### Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| AI integration | Fork OpenCode, runs in dev containers | Like Kilo Code — proven model, OpenCode provides the agent foundation |
| Visual layer | Custom Next.js web app | Full control over UX, compliance dashboards, pipeline designer |
| Workspace isolation | 1 K8s namespace per workspace | Full isolation, operator-managed ResourceQuotas and NetworkPolicies |
| Container runtime | K8s Deployment or StatefulSet | Deployment for stateless workspaces, StatefulSet for stateful services |
| Collaboration | Co-editing via Yjs/CRDT | Multiple users, multiple AI sessions, real-time presence |
| AI model backend | Platform model-proxy | Everything uses the internal proxy → routes to deployer's chosen AI provider |
| Auth | Basic Auth (permanent) + OIDC (optional) | Always accessible, OIDC for enterprise SSO when needed |
| UI components | shadcn/ui + Tailwind | Customizable, accessible, modern, no heavy dependencies |

---

## Compliance & Security Model

### NIST 800-53 Controls

The platform implements 26 controls across 11 families:

- **AC** (Access Control): AC-2, AC-3, AC-6, AC-17
- **AU** (Audit): AU-2, AU-3, AU-6, AU-9, AU-12
- **CM** (Configuration Management): CM-2, CM-3, CM-5, CM-6, CM-7, CM-8
- **IA** (Identification): IA-2, IA-5
- **MP** (Media Protection): MP-5
- **PE** (Physical): PE-1
- **PL** (Planning): PL-2
- **PS** (Personnel): PS-3
- **RA** (Risk Assessment): RA-3, RA-5
- **SA** (System Acquisition): SA-9
- **SC** (System Communications): SC-7, SC-8, SC-12, SC-13, SC-28
- **SI** (System Integrity): SI-2, SI-4

### Hard Constraints Enforced by the Platform

1. **PostgreSQL ONLY** for data storage — no SQLite, MongoDB, Redis, or external databases
2. **Model Proxy ONLY** for AI API calls — no direct OpenAI/Anthropic/external API calls
3. **SecretRequest CRDs ONLY** for secrets — no hardcoded credentials, no .env files in production
4. **Default deny-all** NetworkPolicy on every app namespace — egress must be explicitly requested
5. **All AI model usage is audit-logged** — full request/response metadata tracked
6. **ABAC policy engine** — attribute-based access control on every deployment and promotion
7. **Environment promotion gates** — dev → staging requires internal clearance, staging → production requires confidential clearance + MFA + platform-engineer group

### Data Classification

| Level | Storage | AI Models | Network |
|-------|---------|-----------|---------|
| `public` | Any PG table | Any model | Default |
| `internal` | Encrypted columns | Approved models | Default |
| `confidential` | Encrypted + audit | Restricted models | Egress request required |
| `restricted` | Encrypted + audit + PII scan | Restricted + logged | Isolated namespace |

---

## Technology Stack

| Layer | Technology |
|-------|-----------|
| **Kubernetes** | K8s 1.34+ (Docker Desktop, kind, EKS, GKE, AKS) |
| **Operator** | Go 1.26, controller-runtime, kubebuilder |
| **Backend** | TypeScript, Node.js 22, pnpm monorepo |
| **AI Gateway** | OpenAI-compatible API (model-proxy) |
| **Database** | PostgreSQL (pgvector, pgmq, pg_cron, pgaudit, pgcrypto) |
| **Frontend** | Next.js 15, React 19, shadcn/ui, Tailwind CSS, Monaco Editor, xterm.js |
| **Agent** | Forked OpenCode (workspace containers) |
| **Auth** | Basic Auth + OIDC/SAML SSO |
| **Policy** | OPA Gatekeeper, ABAC engine |
| **Helm** | 9 charts, Helm v3+ |
| **CI/CD** | GitHub Actions |
| **License** | Apache-2.0 |

---

## Repository Structure

```
SecureAI/
├── operator/                     # Go K8s operator (6 CRD types)
│   ├── api/v1/                   # CRD type definitions
│   ├── internal/controller/      # Reconciliation controllers
│   ├── config/crd/bases/         # Generated CRD YAML manifests
│   └── Dockerfile                # Multi-stage Go build (88.9MB image)
├── packages/
│   ├── shared/                   # Shared types, constants, validation (5,854 lines)
│   ├── gateway-api/              # REST API server (7,155 lines)
│   ├── model-proxy/              # AI model gateway (8,766 lines)
│   ├── cli/                      # Forge CLI (6,422 lines)
│   ├── ssp-generator/            # SSP document generator (1,899 lines)
│   └── vscode-extension/         # VS Code extension (1,503 lines)
├── charts/                       # 9 Helm charts
├── pipeline/                     # CI/CD pipeline scripts and configs
├── environments/                 # Environment overlays (dev, staging, production)
├── policies/                     # OPA/Rego policies
├── dev-container/                # Development container Dockerfile
├── DESIGN_FORGE_UI.md            # Forge UI design document
└── GOAL_PLAN.md                  # Master execution plan
```

**Total codebase**: ~58,610 lines TypeScript + ~4,465 lines Go = **~63,000+ lines**
**Test coverage**: 65 TypeScript test files (1,158 tests) + 17 Go tests — all passing

---

## Target Users

1. **Platform Deployers** — Set up the platform in their environment, configure clusters, register AI providers, define ABAC policies
2. **Application Developers** — Create workspaces, interact with AI to build apps, deploy through pipelines
3. **Security/Compliance Officers** — Review audit logs, verify NIST controls, generate SSPs, monitor drift
4. **DevOps Engineers** — Manage pipelines, configure promotion targets, monitor infrastructure

---

## Deployment Model

The platform is designed to be **entirely self-hosted**:

1. Deployer installs Helm charts on their Kubernetes cluster(s)
2. Configures AI provider credentials (OpenAI API key, Anthropic key, or self-hosted Ollama endpoint) in model-proxy
3. Optionally configures OIDC/SAML SSO for user authentication
4. Registers target clusters for pipeline promotion (1 cluster or many)
5. Developers access the Forge UI web application and start building

No data leaves the deployer's infrastructure. All AI calls go through the model-proxy which routes to the deployer's chosen AI provider. All data is stored in PostgreSQL running within the cluster.

---

## Differentiation

| Feature | SecureAI Forge | Kilo Code | OpenCode | VS Code + Copilot |
|---------|---------------|-----------|----------|-------------------|
| Self-hosted | ✅ | ❌ | ✅ | ❌ |
| Compliance automation | ✅ NIST 800-53 | ❌ | ❌ | ❌ |
| Audit logging | ✅ All AI calls | ❌ | ❌ | ❌ |
| Pipeline promotion | ✅ Multi-cluster | ❌ | ❌ | ❌ |
| K8s-native | ✅ Operator + CRDs | ❌ | ❌ | ❌ |
| Collaboration | ✅ Co-editing | ❌ | ❌ | ✅ (limited) |
| Policy enforcement | ✅ ABAC + OPA | ❌ | ❌ | ❌ |
| Open source | ✅ Apache-2.0 | ❌ | ✅ | ❌ |
| AI provider agnostic | ✅ 4 providers | ❌ | ✅ | ❌ |
