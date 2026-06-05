# SecureAI Forge — Full Goal Plan

> **Purpose:** Autonomous execution plan covering all 4 phases. Each task is atomic, verifiable, and ordered by dependency.
>
> **Last updated:** 2026-05-25
>
> **Codebase size:** ~23,300 lines across all components (see Appendix A for full inventory).

---

## Legend

| Symbol | Meaning |
|--------|---------|
| ✅ | Already implemented and functional |
| 🔧 | Partially implemented — needs completion |
| 🔲 | Not started — full build required |
| ⏳ | Blocked by an earlier task |

---

## What's Already Done (Summary)

The other session built substantially. Here's the high-water mark:

| Component | Lines | Status |
|-----------|-------|--------|
| `@forge/shared` (types, constants, utils, validation) | 2,451 | ✅ Complete |
| `@forge/cli` (15 commands, services, templates) | 3,029 | 🔧 Partial — no tests, no Dockerfile, some command stubs |
| `@forge/model-proxy` (4 providers, guardrails, rate-limit, cache) | 4,330 | 🔧 Partial — no tests, in-memory stores, no PostgreSQL audit |
| `@forge/gateway-api` (13 routes, ABAC engine, deployment mgr) | 2,303 | 🔧 Partial — no tests, in-memory store, dev-only auth, simulated K8s |
| Go operator (6 CRDs, 5/6 controllers working) | 1,503 | 🔧 Partial — 2 controllers still partial, CRD manifests not generated |
| 7 Helm charts (postgres, model-proxy, gateway-api, opa, monitoring, forge-platform, dev-container) | 2,542 | ✅ Implemented |
| OPA policies (16 Rego files + 3 test files) | 1,619 | ✅ Implemented |
| 3 environment overlays (dev, staging, production) | 1,465 | ✅ Implemented |
| Dev container (Dockerfile + init scripts) | 458 | ✅ Implemented |
| Pipeline (templates + configs + scripts) | 2,163 | ✅ Implemented |
| CI (GitHub Actions) | 99 | ✅ Complete |
| **Total** | **~21,962** | |

**Key gaps across the board:**
1. **Zero test files** in any TypeScript package (vitest configs exist but no `.test.ts` files)
2. **All persistence is in-memory** — gateway-api deployments, model-proxy cache/rate-limit/cost-tracking all reset on restart
3. **Production auth not implemented** — dev-mode JWT decode only, OIDC verification throws error
4. **Gateway API simulates K8s** — uses `setTimeout` instead of real K8s API client
5. **No CRD manifests** — operator Makefile generate target is a stub
6. **`@forge/ssp-generator`** and **`@forge/vscode-extension`** don't exist yet
7. **`charts/vault`** doesn't exist yet
8. **`charts/registry`** is a skeleton placeholder

---

## Phase 1: Complete the Foundation

**Goal:** Every existing component is hardened with tests, real persistence, and production auth. Operator generates real CRD manifests.

### 1.1 — Tests for All TypeScript Packages 🔲

**Priority: HIGH — this is the foundation of reliability**

#### 1.1.1 — `@forge/shared` Tests

Write tests for existing code:
- `tests/validation/forge-yaml.test.ts` — test validateForgeConfig with valid/invalid configs
- `tests/validation/model-registry.test.ts` — test validateModelRegistry with various registry configs
- `tests/validation/policy.test.ts` — test validateABACPolicy with valid/invalid policies
- `tests/utils/names.test.ts` — test sanitizeK8sName, generateNamespaceName, etc.
- `tests/utils/versions.test.ts` — test parseVersion, compareVersions, satisfiesMinimum
- `tests/utils/crypto.test.ts` — test sha256Hash, verifyHash
- `tests/constants/controls.test.ts` — test getControl, listControlIds, listControlsByFamily
- `tests/constants/providers.test.ts` — test getProviderBaseUrl, supportsChat, supportsEmbeddings
- `tests/constants/roles.test.ts` — test canDeployTo, rolesWithDeployAccess
- `tests/constants/environments.test.ts` — test isValidEnvironment

**Verify:** `pnpm --filter @forge/shared test` passes with >80% coverage

#### 1.1.2 — `@forge/model-proxy` Tests

Write comprehensive tests:
- `tests/providers/openai.test.ts` — mock fetch, test request/response transform
- `tests/providers/anthropic.test.ts` — mock fetch, test Anthropic-specific format
- `tests/providers/aws-bedrock.test.ts` — mock SDK, test model family detection
- `tests/providers/ollama.test.ts` — mock fetch, test Ollama API format
- `tests/middleware/rate-limiter.test.ts` — test token bucket, check/record, limit enforcement
- `tests/middleware/guardrails.test.ts` — test PII detection, injection detection, sensitive keywords
- `tests/middleware/cost-tracker.test.ts` — test cost accumulation, report generation
- `tests/services/model-registry.test.ts` — test YAML loading, model lookup, validation
- `tests/services/cache.test.ts` — test hit/miss, TTL expiry, LRU eviction
- `tests/utils/patterns.test.ts` — test each regex pattern individually
- `tests/utils/transform.test.ts` — test to/from format conversions for each provider
- `tests/routes/chat-completions.test.ts` — integration test with mocked providers
- `tests/routes/embeddings.test.ts` — integration test with mocked providers

**Verify:** `pnpm --filter @forge/model-proxy test` passes with >80% coverage

#### 1.1.3 — `@forge/gateway-api` Tests

Write comprehensive tests:
- `tests/middleware/auth.test.ts` — test token extraction, dev-mode parsing
- `tests/middleware/rbac.test.ts` — test group→role mapping, hasPermission
- `tests/services/abac-engine.test.ts` — test each operator (eq, ne, in, gte, lte, contains), test default policies
- `tests/services/deployment-manager.test.ts` — test deploy flow, status tracking, error types
- `tests/services/access-manager.test.ts` — test request/approve/deny/list flows
- `tests/services/compliance-service.test.ts` — test compliance status generation
- `tests/services/ssp-service.test.ts` — test SSP document generation
- `tests/routes/deploy.test.ts` — test endpoint validation and response format
- `tests/routes/access.test.ts` — test all access endpoints with RBAC
- `tests/routes/promotion.test.ts` — test MFA gate, ABAC check
- `tests/store/memory-store.test.ts` — test CRUD operations

**Verify:** `pnpm --filter @forge/gateway-api test` passes with >80% coverage

#### 1.1.4 — `@forge/cli` Tests

Write tests for CLI commands:
- `tests/commands/init.test.ts` — test project scaffolding (mocked filesystem)
- `tests/commands/build.test.ts` — test build flow (mocked docker)
- `tests/commands/deploy.test.ts` — test deploy flow (mocked gateway client)
- `tests/commands/install.test.ts` — test approved/unapproved library flows
- `tests/commands/secrets.test.ts` — test secret mount/generate/list
- `tests/commands/db.test.ts` — test db shell, migrate, encrypt-column
- `tests/commands/access.test.ts` — test access request/approve/list
- `tests/commands/promote.test.ts` — test env validation, MFA check
- `tests/commands/check.test.ts` — test ABAC check display
- `tests/commands/compliance.test.ts` — test compliance status display
- `tests/services/gateway-client.test.ts` — test all HTTP methods
- `tests/services/auth.test.ts` — test OIDC device flow (mocked HTTP)
- `tests/services/config.test.ts` — test loadForgeConfig, saveForgeConfig
- `tests/services/template.test.ts` — test template generation

**Verify:** `pnpm --filter @forge/cli test` passes with >70% coverage

---

### 1.2 — Operator: Complete Remaining Work 🔧

#### 1.2.1 — Fix Makefile Generate Target

**File:** `operator/Makefile`
**Current:** `generate` target prints "Generating code (stubs)..."
**Target:**
- Add `controller-gen` dependency (download via `go install`)
- Wire `generate` target to run `controller-gen object:headerFile=...`
- Add `manifests` target to generate CRD YAML files to `config/crd/bases/`
- Update `install` target to apply generated CRDs

**Verify:** `make generate && make manifests` produces CRD YAML files for all 6 CRD types

#### 1.2.2 — Complete ApprovalRequest Controller

**File:** `operator/internal/controller/approvalrequest_controller.go`
**Current:** 112 lines — sets pending status, logs transitions. Comments indicate planned downstream actions.
**Target:**
- On `approved` with `Spec.Type == "library"`: create/update ConfigMap in shared-services namespace with new library entry
- On `approved` with `Spec.Type == "model"`: update ModelRegistry CR with new model entry
- On `approved` with `Spec.Type == "egress"`: create NetworkPolicy allowing the approved egress
- On `approved` with `Spec.Type == "promotion"`: trigger ForgeDeployment CR creation
- On `denied`: emit Kubernetes Event with denial reason
- Add finalizer for cleanup
- Add Go unit tests in `operator/internal/controller/approvalrequest_controller_test.go`

**Verify:** `go test ./internal/controller/...` passes; test creates ApprovalRequest CR, approves it, verifies downstream resource created

#### 1.2.3 — Complete ModelRegistry Controller

**File:** `operator/internal/controller/modelregistry_controller.go`
**Current:** 134 lines — syncs spec to single ConfigMap as JSON
**Target:**
- Validate model entries: provider in approved list, required fields present
- Generate environment-specific ConfigMaps (one per env with only that env's models)
- Validate SHA256 hash format for Ollama models
- Set `Status.Ready = true` only after all validations pass
- Set `Status.Models` to actual count of enabled models
- Add Go unit tests

**Verify:** `go test ./internal/controller/...` passes; ModelRegistry CR produces validated ConfigMaps

---

### 1.3 — Model Proxy: Production Hardening 🔧

#### 1.3.1 — PostgreSQL Audit Logging

**File:** `packages/model-proxy/src/services/audit-log.ts`
**Current:** 173 lines — JSON to stdout only. PostgreSQL `writeToPostgres` is a stub.
**Target:**
- Implement PostgreSQL persistence for audit logs using `pg` or `postgres.js` driver
- Create `model_proxy_requests` table schema (timestamp, service_account, model, provider, tokens_in, tokens_out, latency_ms, status_code, guardrail_flags)
- Batch inserts for performance (buffer 100 rows or 5 seconds, whichever first)
- Fall back to stdout-only if PostgreSQL is unavailable (graceful degradation)
- Add configuration: `AUDIT_DB_URL` environment variable (optional)

**Verify:** Integration test writes audit entries to PostgreSQL and reads them back

#### 1.3.2 — PostgreSQL Cost Tracking Persistence

**File:** `packages/model-proxy/src/middleware/cost-tracker.ts`
**Current:** 151 lines — in-memory Map only
**Target:**
- Add PostgreSQL persistence layer for cost tracking
- Create `model_proxy_costs` table (date, service_account, model, provider, total_tokens, request_count, estimated_cost)
- Daily aggregation: in-memory accumulation → flush to PostgreSQL every 5 minutes
- On startup: load last known state from PostgreSQL
- Expose `/v1/usage` endpoint for querying cost data
- Fall back to in-memory if PostgreSQL unavailable

**Verify:** Integration test tracks costs across service restart

#### 1.3.3 — Rate Limiter: Configurable Backend

**File:** `packages/model-proxy/src/middleware/rate-limiter.ts`
**Current:** 198 lines — in-memory token bucket
**Target:**
- Add option for PostgreSQL-backed rate limiting (for multi-replica deployments)
- Use pgmq or a simple PostgreSQL table for distributed rate limit state
- Default to in-memory for single-replica (dev)
- Configuration: `RATE_LIMIT_BACKEND=memory|postgres`

**Verify:** Rate limits persist across service restart when using PostgreSQL backend

#### 1.3.4 — Production Auth: OIDC Token Verification

**File:** `packages/model-proxy/src/middleware/auth.ts`
**Current:** 129 lines — base64-decodes JWT payload, no signature verification
**Target:**
- Add proper OIDC token verification using JWKS endpoint
- Fetch and cache JWKS public keys from SSO provider
- Verify JWT signature, expiration, and audience
- Fall back to K8s service account token validation for in-cluster calls
- Configuration: `OIDC_ISSUER_URL`, `OIDC_AUDIENCE`, `OIDC_JWKS_URL`

**Verify:** Unit tests with signed test JWTs (valid, expired, wrong audience, bad signature)

---

### 1.4 — Gateway API: Production Hardening 🔧

#### 1.4.1 — Real Kubernetes Client

**File:** `packages/gateway-api/src/services/deployment-manager.ts`
**Current:** 160 lines — simulates deployment progress with `setTimeout`
**Target:**
- Replace simulation with real Kubernetes API client (`@kubernetes/client-node`)
- `deploy()`: create ForgeDeployment CR via K8s API, watch for status changes
- `getStatus()`: read ForgeDeployment CR status from K8s API
- Watch CR status for real phase transitions (pending → deploying → running/failed)
- Handle K8s API errors gracefully

**Verify:** Integration test with mock K8s API server creates ForgeDeployment CR and watches status

#### 1.4.2 — PostgreSQL Persistence

**File:** `packages/gateway-api/src/store/memory-store.ts`
**Current:** 165 lines — in-memory Maps for deployments, access requests, compliance
**Target:**
- Add PostgreSQL-backed store implementation
- Tables: `gateway_deployments`, `gateway_access_requests`, `gateway_compliance`
- Replace in-memory store with PostgreSQL store when `DATABASE_URL` is configured
- Fall back to in-memory when no database configured (dev mode)
- On startup: load state from PostgreSQL

**Verify:** Deployments and access requests survive service restart

#### 1.4.3 — Production OIDC Auth

**File:** `packages/gateway-api/src/middleware/auth.ts`
**Current:** 141 lines — dev mode base64-decodes JWT; prod mode throws AuthError
**Target:**
- Implement full OIDC token verification (same pattern as model-proxy 1.3.4)
- Extract claims: sub, groups, email, department, clearance, project, mfa_verified
- Map groups to RBAC roles using existing `@forge/shared/constants/roles`
- Reject requests with invalid/expired tokens in production mode
- Support configuration via `OIDC_ISSUER_URL`, `OIDC_AUDIENCE`

**Verify:** Production mode validates real OIDC tokens and extracts claims

---

### 1.5 — CLI: Complete Remaining Work 🔧

#### 1.5.1 — Fix Stub Commands

Several CLI commands use `setTimeout` mocks instead of real implementations:
- `forge install` (unapproved flow) — should create ApprovalRequest CR via gateway API
- `forge secrets rotate` — should trigger rotation via gateway API or operator
- `forge metrics` — should query Prometheus metrics endpoint instead of repurposing permissions

**Files:** `packages/cli/src/commands/install.ts`, `secrets.ts`, `metrics.ts`
**Target:** Replace all `setTimeout` stubs with real API calls

**Verify:** Each previously-stubbed command makes real API calls in tests

#### 1.5.2 — CLI Dockerfile

Create `packages/cli/Dockerfile`:
- Multi-stage build producing standalone `forge` binary using Node.js SEA (Single Executable Application)
- Or: produce a minimal container with node + compiled CLI that can be used in CI
- Non-root runtime user

**Verify:** `docker build -t forge-cli packages/cli/ && docker run forge-cli forge --version` works

#### 1.5.3 — App Templates for `forge init`

**File:** `packages/cli/src/services/template.ts`
**Current:** 151 lines — generates from Handlebars templates for Node.js and Python
**Target:**
- Verify templates produce valid, buildable projects
- Add Go/Gin template
- Ensure generated Dockerfile uses forge base images
- Ensure generated forge.yaml passes validation
- Add `tests/fixtures/` with expected outputs for snapshot testing

**Verify:** `forge init test-app --lang python && forge build` succeeds end-to-end

---

### Phase 1 Exit Criteria

- [ ] All 4 TypeScript packages have >70% test coverage
- [ ] `pnpm test` passes across all packages
- [ ] `go test ./...` passes in operator with all controller tests
- [ ] Operator CRD YAML manifests are generated (`make manifests`)
- [ ] Model proxy persists audit logs and costs to PostgreSQL
- [ ] Model proxy verifies OIDC tokens in production mode
- [ ] Gateway API creates real K8s CRs (not simulated)
- [ ] Gateway API persists state to PostgreSQL
- [ ] Gateway API validates OIDC tokens in production mode
- [ ] All CLI command stubs replaced with real implementations
- [ ] CLI has a working Dockerfile
- [ ] `forge init → build → deploy --env dev` works end-to-end

---

## Phase 2: Security & Identity

**Goal:** Full OIDC/SAML identity, production-ready Vault integration, and every component uses real K8s APIs.

### 2.1 — Vault Helm Chart 🔲

**Directory:** `charts/vault/`

Create Helm chart for HashiCorp Vault:
- Standalone mode (dev) or HA mode (staging/prod)
- Transit Engine for key-at-rest encryption
- PKI backend for internal TLS certificates
- Auto-unseal: Shamir (dev), Kubernetes auth (staging/prod)
- Audit logging to file + stdout
- Values: dev (standalone, in-memory), staging (HA, file storage), production (HA, integrated storage)
- Sealed Secrets as a fallback chart for environments without Vault

**Verify:** `helm install vault charts/vault/` deploys working Vault. Can write/read secrets via CLI.

### 2.2 — Vault Integration in Operator 🔲

Wire the operator's `secretrequest_controller.go` to real Vault:
- `vault-ref` type: use Vault KV v2 API to read secrets, create K8s Secret with values
- `generated` type: generate cryptographically random value using `crypto/rand`, store in Vault, create K8s Secret
- Rotation: watch for rotation schedule annotation, re-read from Vault on trigger
- Use Vault Kubernetes auth method (service account token → Vault token)

**Verify:** Create SecretRequest CR → operator reads from Vault → K8s Secret created with real values

### 2.3 — JIT Access: Wire End-to-End 🔧

The pieces exist but aren't fully connected. Wire them:
- CLI `forge access request` → gateway API `POST /gateway/access` → creates AccessRequest CR (already works)
- Operator accessrequest_controller → creates RoleBinding on approval (already works)
- **Gap:** Gateway API needs to create real AccessRequest CRs via K8s API (currently in-memory store)
- **Gap:** CLI `forge access approve` → needs to update AccessRequest CR status via K8s API
- **Gap:** Auto-revocation timer — operator already checks expiry, verify it works

**Verify:** Full flow: request → approve → RoleBinding created → expiry → RoleBinding removed

### 2.4 — Library Approval Flow 🔲

Implement the approved library registry:
- ConfigMap in shared-services namespace with approved library list (JSON)
- Library entry: name, version range, license, last_cve_check, approved_by, approved_at
- CLI `forge install <package>`:
  - Read ConfigMap from cluster
  - If package found in approved list → install via pip/npm
  - If not found → create ApprovalRequest CR with type=library
  - Poll approval status, install when approved
- Operator approvalrequest_controller handles `library` type (task 1.2.2)

**Verify:** `forge install fastapi` installs immediately. `forge install unknown-lib` creates approval request.

### 2.5 — Pipeline: Wire to Real Infrastructure 🔧

The pipeline scripts and templates exist but some steps have placeholder `echo` commands:
- `pipeline/scripts/build.sh` — verify it runs real pnpm commands
- `pipeline/scripts/scan.sh` — verify trivy/grype commands work with real images
- `pipeline/scripts/sign.sh` — verify cosign commands work with real keys
- `pipeline/scripts/deploy.sh` — verify helm upgrade works against real cluster
- `pipeline/scripts/promote.sh` — verify cross-environment promotion
- Replace any placeholder echo commands with real implementations

**Verify:** Push to test branch triggers full pipeline that builds, scans, signs, and deploys.

---

### Phase 2 Exit Criteria

- [ ] Vault deploys and manages secrets with operator integration
- [ ] OIDC authentication works end-to-end (login → token → claims → policy)
- [ ] JIT access request/approve/revoke flow works with real K8s RBAC
- [ ] Library approval flow: approved packages install, unapproved create requests
- [ ] Pipeline builds, scans, signs, and deploys real images
- [ ] All services persist state to PostgreSQL
- [ ] All services validate OIDC tokens in production mode

---

## Phase 3: Developer Experience & VS Code

**Goal:** Polished developer experience with VS Code extension, database migrations, and model proxy advanced features.

### 3.1 — VS Code Extension 🔲

**Package:** `packages/vscode-extension/`

#### 3.1.1 — Extension Scaffold

Create `packages/vscode-extension/`:
- `package.json` with VS Code extension manifest (activation events, commands, views)
- `tsconfig.json` extending root config
- Source structure:
  ```
  src/
  ├── extension.ts          # Activation entry point
  ├── commands/
  │   ├── init.ts           # Forge: Init Project
  │   ├── build.ts          # Forge: Build
  │   ├── deploy.ts         # Forge: Deploy
  │   ├── install.ts        # Forge: Install Library
  │   └── compliance.ts     # Forge: Compliance Status
  ├── providers/
  │   ├── forge-yaml.ts     # Validation + hover for forge.yaml
  │   ├── status-bar.ts     # Status bar item
  │   └── tree-view.ts      # Tree data provider for models/secrets/deployments
  ├── panels/
  │   └── compliance.ts     # Webview panel for compliance dashboard
  └── services/
      └── forge-cli.ts      # Wrapper around forge CLI commands
  ```

**Verify:** Extension loads in VS Code development host. All commands appear in palette.

#### 3.1.2 — Extension Features

- **Command Palette**: `Forge: Init Project` → wizard (language, framework, impact), calls `forge init`
- **Hover Provider**: Hover over library in `package.json` → show approval status
- **Diagnostics**: Validate `forge.yaml` and show inline errors/warnings
- **Status Bar**: Show current app name, environment, compliance status
- **Webview Panel**: Compliance dashboard with NIST control status grid
- **Tree View**: Models, secrets, deployments browsable in sidebar
- **Terminal Integration**: Forge commands run in integrated terminal

**Verify:** Extension passes `vsce ls` and `vsce package`. All features work with test project.

#### 3.1.3 — Extension Build Pipeline

- Add to `pnpm-workspace.yaml`
- Add build/test/lint scripts to `package.json`
- Add to CI pipeline
- Add Dockerfile (optional — for testing in container)

**Verify:** `pnpm --filter @forge/vscode-extension build` succeeds

---

### 3.2 — Database Migration Tooling 🔲

#### 3.2.1 — Schema Migration Service

Create `packages/cli/src/services/migration.ts`:
- `generateMigration(name)`: create timestamped SQL file (`20260525120000_<name>.sql`)
- `applyMigrations()`: run all pending `.sql` files in order against app database
- Track applied migrations in `schema_migrations` table
- Support down migrations (`<timestamp>_<name>_down.sql`)
- `forge db migrate <name>` generates the file
- `forge db migrate:apply` applies all pending
- `forge db migrate:rollback` rolls back last batch

**Verify:** Can generate, apply, and rollback migrations against PostgreSQL

#### 3.2.2 — pgcrypto Column Encryption

Extend `forge db encrypt-column`:
- Generate migration SQL: `ALTER TABLE ... ADD COLUMN <col>_encrypted BYTEA`
- Generate backfill SQL: `UPDATE ... SET <col>_encrypted = pgp_sym_encrypt(<col>::text, key)`
- Generate cleanup SQL (optional): `ALTER TABLE ... DROP COLUMN <col>`
- Update `forge.yaml` data classification with encryption flag
- Store encryption key reference in Vault

**Verify:** `forge db encrypt-column users.ssn` produces valid SQL that encrypts the column

---

### 3.3 — Model Proxy Advanced Features 🔧

#### 3.3.1 — Fallback Routing + Circuit Breaker

**File:** `packages/model-proxy/src/routes/chat-completions.ts`
**Current:** 373 lines — routes to primary provider, no fallback
**Target:**
- If primary model/provider fails (timeout, 500, rate limit): look up fallback model in registry
- Circuit breaker: track failure rate per provider. Open circuit after 5 failures in 60s. Half-open after 30s cooldown.
- Log all fallback/circuit events for audit

**Verify:** Unit tests for fallback trigger, circuit breaker open/close/half-open transitions

#### 3.3.2 — Model Integrity Verification

Add SHA256 verification for Ollama models:
- On first request to an Ollama model: compute SHA256 of model file
- Compare against `hash_sha256` field in ModelRegistry
- If mismatch: reject request, emit alert, set model status unhealthy
- Cache verification result (don't re-hash every request)

**Verify:** Unit test with mock file. Hash mismatch detection works.

#### 3.3.3 — Response Cache: Persistent Backend

**File:** `packages/model-proxy/src/services/cache.ts`
**Current:** 211 lines — in-memory LRU only
**Target:**
- Add PostgreSQL cache backend option for multi-replica deployments
- Store cache entries in `model_proxy_cache` table (hash → response → TTL → created_at)
- Configuration: `CACHE_BACKEND=memory|postgres`

**Verify:** Cache survives service restart when using PostgreSQL backend

---

### Phase 3 Exit Criteria

- [ ] VS Code extension loads, all commands work, compliance dashboard renders
- [ ] `forge db migrate:apply` runs migrations against PostgreSQL
- [ ] `forge db encrypt-column` generates valid pgcrypto SQL
- [ ] Model proxy falls back to secondary model on primary failure
- [ ] Model proxy circuit breaker opens/closes correctly
- [ ] Model proxy verifies SHA256 of local Ollama models
- [ ] Full end-to-end test: init → build → deploy → promote → compliance

---

## Phase 4: Compliance, SSP & Production Hardening

**Goal:** SSP auto-generation, continuous compliance monitoring, production hardening, release readiness.

### 4.1 — SSP Generator 🔲

**Package:** `packages/ssp-generator/`

#### 4.1.1 — SSP Generator Package

Create `packages/ssp-generator/`:
- `package.json`, `tsconfig.json`, `vitest.config.ts`
- Source structure:
  ```
  src/
  ├── index.ts              # Entry point — CLI-callable
  ├── generator.ts          # Main SSP generation logic
  ├── templates/
  │   ├── ssp-template.ts   # SSP document template
  │   ├── poam-template.ts  # POAM template
  │   └── controls/         # Per-control implementation templates
  ├── services/
  │   ├── control-mapper.ts # Map platform controls → NIST 800-53 evidence
  │   ├── evidence.ts       # Collect evidence from pipeline artifacts + cluster state
  │   └── document.ts       # Markdown generation engine
  └── types.ts              # Internal types
  ```

**Verify:** `pnpm --filter @forge/ssp-generator build` succeeds

#### 4.1.2 — NIST 800-53 Control Mapping

Map all 22 controls from `@forge/shared/constants/controls` to platform evidence:
- For each control: implementation description, evidence source, status, responsible party
- Evidence sources: OPA policies, Helm chart configs, pipeline scan results, operator CRD state
- Auto-populate from cluster state where possible
- Manual fields: responsible party, authorization date

**Verify:** `generateControlMapping()` produces valid entries for all 22 controls

#### 4.1.3 — SSP Document Generation

- `forge ssp generate --impact moderate`:
  - SSP document (Markdown) with all sections per RMF template
  - Control implementation narratives for each mapped control
  - Evidence attachments (SBOM references, scan report summaries)
  - POAM template for open items
  - ATO package summary
- Output to `.forge/ssp/` directory
- Optional: HTML output via Markdown rendering

**Verify:** `forge ssp generate --impact moderate` produces complete SSP document

#### 4.1.4 — SSP Generator Tests

- Test control mapping for each control
- Test document generation with fixture data
- Test POAM template generation
- Test evidence collection (mocked sources)

**Verify:** `pnpm --filter @forge/ssp-generator test` passes with >80% coverage

---

### 4.2 — Compliance Dashboard (Gateway API) 🔧

#### 4.2.1 — Continuous Control Monitoring

Add to `packages/gateway-api/src/routes/`:
- `GET /gateway/compliance/status` — overall compliance score and status
- `GET /gateway/compliance/controls` — per-control status with evidence links
- `GET /gateway/compliance/drift` — compare current cluster state against approved baseline

Compliance evaluation:
- Background job: periodically check each NIST control implementation
- Compare live state (OPA constraints, network policies, image signatures) against expected state
- Store results in PostgreSQL `compliance_checks` table
- Calculate compliance score (percentage of controls passing)

**Verify:** Can query compliance status. Drift detection identifies non-compliant resources.

#### 4.2.2 — Audit Logging Integration

- Model proxy: already writes audit logs (will be PostgreSQL-persisted after 1.3.1)
- Gateway API: add request audit logging to PostgreSQL `audit.gateway_requests`
- Operator: emit Kubernetes events for all CR changes (already partially done)
- PostgreSQL pgaudit: already configured in production environment overlay
- Retention: 7 years via PostgreSQL partitioning (pg_partman)
- Export: `forge compliance export-audit --from <date> --to <date>` queries and formats audit entries

**Verify:** Every platform action produces an auditable entry. Can export audit logs by date range.

---

### 4.3 — Container Registry 🔧

#### 4.3.1 — Harbor + Notary Chart

**Directory:** `charts/registry/`
**Current:** Skeleton placeholder
**Target:**
- Harbor deployment (core, registry, portal, jobservice, database, redis, trivy scanner)
- Notary v2 for image signing and verification
- Image signing required in staging/prod (enforced by OPA admission policy)
- Trivy scanner integration for automated vulnerability scanning on push
- RBAC: developers push to dev projects, platform-engineers push to all
- Garbage collection cron job for old image tags
- PVC for storage, or S3 backend for production

**Verify:** Can push image to Harbor, sign with cosign, deploy signed image. Unsigned image rejected in staging.

---

### 4.4 — Production Hardening 🔧

#### 4.4.1 — Network Hardening Verification

The production environment overlay already has extensive network policies (169 lines of egress policy). Verify:
- Default-deny all ingress and egress works
- Explicit allow rules function correctly
- DNS filtering via CoreDNS blocks unapproved domains
- Egress to model-proxy is the only external AI access path
- Test with a sample app deployment

**Verify:** Deploy non-compliant app → blocked. Deploy compliant app → succeeds.

#### 4.4.2 — Pod Security Verification

OPA admission policies already exist (no_privileged, pod_security, readonly_rootfs, resource_limits). Verify:
- All 6 Gatekeeper constraints deploy and enforce
- Production mode: reject non-compliant pods
- Test each constraint individually with non-compliant pod specs

**Verify:** `opa test policies/` passes. Deploy test pods — non-compliant rejected, compliant accepted.

#### 4.4.3 — Performance Benchmarking

- Model proxy: measure P99 latency with 100 concurrent requests to each provider
- PostgreSQL: verify PgBouncer handles 1000+ connections
- Gateway API: measure ABAC evaluation time (target < 100ms)
- Operator: measure namespace provisioning time (target < 30s)

**Verify:** All NFRs from the spec are met (see Appendix C)

---

### 4.5 — Release Preparation 🔲

#### 4.5.1 — Version and Release Pipeline

- All packages: verify semantic versioning is correct
- Helm charts: verify chart version matches app version
- Container images: verify tagging scheme
- Test changeset flow: `pnpm changeset` → `pnpm version` → `pnpm release`
- Generate CHANGELOG.md from changesets
- Create release workflow in `.github/workflows/release.yml`

**Verify:** Can bump version, generate changelog, and create a release

#### 4.5.2 — Security Review

- `npm audit` across all packages — zero critical/high
- `go vuln check ./...` in operator — zero findings
- Trivy scan of all container images — zero critical/high
- SBOM verification: every dependency accounted for
- License scan: no forbidden licenses
- Code review checklist for all packages

**Verify:** Security scan pipeline passes with zero critical/high findings

---

### Phase 4 Exit Criteria

- [ ] `forge ssp generate --impact moderate` produces complete SSP document
- [ ] All 22 NIST controls mapped with evidence
- [ ] Compliance dashboard shows real-time control status
- [ ] Drift detection identifies non-compliant resources
- [ ] Audit logs capture all actions with 7-year retention
- [ ] Harbor deploys, signs images, blocks unsigned images in staging
- [ ] Production environment passes all strict policy checks
- [ ] All NFRs met (see Appendix C)
- [ ] Security scan passes with zero critical/high findings
- [ ] Full platform deploys cleanly to a production-grade cluster

---

## Build Order & Parallelization

```
Phase 1 (can be parallelized):
├── 1.1 Tests for all 4 TS packages (4 parallel workstreams)
├── 1.2 Operator completion (Go — independent)
├── 1.3 Model proxy hardening (after 1.1.2 tests)
├── 1.4 Gateway API hardening (after 1.1.3 tests)
└── 1.5 CLI completion (after 1.1.4 tests)

Phase 2 (sequential dependencies):
├── 2.1 Vault chart (independent)
├── 2.2 Vault operator integration (after 2.1)
├── 2.3 JIT access wiring (after 1.4)
├── 2.4 Library approval flow (after 1.2.2)
└── 2.5 Pipeline wiring (after 1.5)

Phase 3 (can be parallelized):
├── 3.1 VS Code extension (independent)
├── 3.2 Database migration tooling (after 1.5)
└── 3.3 Model proxy advanced (after 1.3)

Phase 4 (sequential dependencies):
├── 4.1 SSP generator (after 1.1.1 shared tests)
├── 4.2 Compliance dashboard (after 4.1)
├── 4.3 Container registry (after 2.5 pipeline)
├── 4.4 Production hardening (after all of Phase 2)
└── 4.5 Release preparation (after 4.4)
```

**Maximum parallelization:** Phase 1 can have 5+ parallel workstreams. Phase 3 can have 3.

---

## Dependency Graph

```
@forge/shared ✅ ──→ @forge/cli 🔧 ──→ @forge/vscode-extension 🔲
                  ──→ @forge/model-proxy 🔧 ──→ (fallback, circuit breaker)
                  ──→ @forge/gateway-api 🔧 ──→ @forge/ssp-generator 🔲
                  ──→ @forge/ssp-generator 🔲

Go Operator 🔧 (2 controllers need completion)
Helm Charts ✅ (7 implemented, registry needs Harbor)
OPA Policies ✅ (16 policies with tests)
Environments ✅ (3 overlays with production hardening)
Pipeline ✅ (scripts + configs + templates)
Dev Container ✅ (Dockerfile + init scripts)
```

---

## Appendix A: Full Codebase Inventory (2026-05-25)

### TypeScript Packages

| Package | Files | Lines | Status | Key Gaps |
|---------|-------|-------|--------|----------|
| `@forge/shared` | 24 | 2,451 | ✅ Complete | No tests |
| `@forge/cli` | 29 | 3,029 | 🔧 Partial | No tests, 3 stub commands, no Dockerfile |
| `@forge/model-proxy` | 24 | 4,330 | 🔧 Partial | No tests, in-memory stores, dev-only auth, no PG audit |
| `@forge/gateway-api` | 25 | 2,303 | 🔧 Partial | No tests, in-memory store, dev-only auth, simulated K8s |
| `@forge/ssp-generator` | 0 | 0 | 🔲 None | Not started |
| `@forge/vscode-extension` | 0 | 0 | 🔲 None | Not started |

### Go Operator

| Component | Files | Lines | Status | Key Gaps |
|-----------|-------|-------|--------|----------|
| CRD types (6) | 9 | 1,147 | ✅ Complete | CRD YAML manifests not generated |
| Controllers (4/6) | 4 | ~1,035 | ✅ Complete | — |
| Controllers (2/6) | 2 | ~246 | 🔧 Partial | ApprovalRequest (no downstream), ModelRegistry (ConfigMap only) |
| Infra (main, Dockerfile, Makefile, go.mod) | 4 | 179 | 🔧 Partial | Makefile generate target broken |

### Helm Charts

| Chart | Lines | Status | Notes |
|-------|-------|--------|-------|
| `forge-platform` | 116 | ✅ | Umbrella chart with subchart refs |
| `postgres` | 414 | ✅ | StatefulSet + 6 extensions in init script |
| `model-proxy` | 338 | ✅ | Deployment + ConfigMap + NetworkPolicy |
| `gateway-api` | 305 | ✅ | Deployment + Ingress + NetworkPolicy |
| `opa-policies` | 161 | ✅ | 6 Gatekeeper constraints + templates |
| `monitoring` | 637 | ✅ | Prometheus + Grafana + 5 dashboards |
| `dev-container` | 193 | ✅ | Deployment + PVC + NetworkPolicy |
| `registry` | 52 | ⚠️ Skeleton | Explicitly Phase 2 placeholder |
| `vault` | 0 | 🔲 Missing | Not created |

### OPA Policies

| Policy Group | Files | Lines | Status |
|-------------|-------|-------|--------|
| Admission (6 policies + tests) | 7 | 708 | ✅ |
| ABAC (5 policies + tests) | 6 | 558 | ✅ |
| Data Classification (2 policies + tests) | 3 | 353 | ✅ |

### Environments

| Environment | Files | Lines | Status |
|-------------|-------|-------|--------|
| Dev | 7 | 312 | ✅ |
| Staging | 7 | 360 | ✅ |
| Production | 9 | 793 | ✅ |

### Dev Container

| File | Lines | Status |
|------|-------|--------|
| Dockerfile | 141 | ✅ |
| scripts/init.sh | 146 | ✅ |
| configs/ | 171 | ✅ |

### Pipeline

| Component | Files | Lines | Status |
|-----------|-------|-------|--------|
| Templates (build-scan, deploy, security-gates) | 3 | 653 | ✅ |
| Configs (dev, staging, production pipelines) | 3 | 666 | ✅ |
| Scripts (build, deploy, promote, scan, sign) | 5 | 844 | ✅ |

---

## Appendix B: Risk Register

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| Test coverage gap | High | High | Write tests FIRST in Phase 1 before any new features |
| In-memory state loss on restart | High | Medium | PostgreSQL persistence is Phase 1 priority |
| OIDC provider incompatibility | Medium | High | Abstract behind interface, test with Keycloak |
| Vault operational complexity | High | Medium | Sealed Secrets as fallback, make Vault optional |
| Model proxy P99 latency | Medium | High | Benchmark early, profile hot paths, cache aggressively |
| Harbor deployment complexity | Medium | Medium | Use official Harbor Helm chart, minimal customization |
| K8s API client in gateway-api | Low | High | Use `@kubernetes/client-node` — well-maintained |

---

## Appendix C: Non-Functional Requirements

| Requirement | Target | Verification Method |
|-------------|--------|-------------------|
| Pipeline time (build + scan + deploy) | < 10 min | Run full pipeline on sample app |
| CVE patch SLA (base images) | 24 hours | Automated base image rebuild on CVE disclosure |
| Secret rotation | Configurable | Test rotation via `forge secrets rotate` |
| Policy evaluation time | < 100ms | Benchmark ABAC engine with 1000 evaluations |
| Monitoring retention | 90 days | Verify Prometheus retention config |
| Audit log retention | 7 years | Verify PostgreSQL partitioning + pg_partman config |
| Uptime (shared services) | 99.9% | Verify replica counts + health checks |
| Namespace provisioning | < 30s | Benchmark `forge deploy` with operator |
| PgBouncer connections | 1000+ | Load test with `pgbench` |
| pgvector index (1M vectors) | < 5 min build | Benchmark with test dataset |
| pgmq message latency | < 50ms | Benchmark enqueue→dequeue |
| Model proxy P99 | < 500ms (internal) | Load test with 100 concurrent requests |
| Dev container startup | < 10s | Time `forge shell` to prompt |
| CLI command response | < 2s | Benchmark `forge status`, `forge check` |
