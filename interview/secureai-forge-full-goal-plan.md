---
sessionID: ses_19f997541ffe7cpmQGw7Ed0Sgl
baseMessageCount: 0
updatedAt: 2026-05-25T18:33:53.912Z
---

# We already started building this but i want a full goal plan created so you can work non-stop on completing this idea we had: # SecureAI Forge — AI Application Development Stack for Regulated Environments

## Vision

A closed-loop application development platform specifically designed for **regulated environments** (federal contracting, FISMA Moderate/High, NIST 800-53, ATO-bound workloads). Developers build AI-powered applications inside a **pre-approved, pre-hardened tech stack** — nothing gets in without policy control, every dependency is auditable, and every deployment is RMF-accreditable out of the box.

Think: an internal PaaS where security *is* the developer experience, and developers never touch credentials.

---

## Problem Statement

Organizations pursuing ATOs for AI applications face a brutal reality:

- Every new library, framework, or service adds to the **System Security Plan (SSP)**
- Each dependency requires a **vulnerability scan**, **SBOM entry**, and **security review**
- Kubernetes is the runtime standard, but every cluster needs **custom hardening**, **network policies**, **RBAC**, and **pod security standards**
- CI/CD pipelines must generate **artifact signatures**, **compliance evidence**, and **continuous monitoring data**
- Developers need credentials for everything — databases, model APIs, secrets — and that's a security nightmare
- AI model access is scattered across cloud providers, local deployments, and hardcoded keys

**SecureAI Forge eliminates this tension by making the secure path the only path — and the easy path.**

---

## Core Principles

1. **Default to compliant.** Every artifact produced is RMF-ready by default.
2. **FOSS only.** Every component is free open-source or free-to-use-and-resell. No vendor lock-in, no per-seat fees, no "open core" traps.
3. **One database to rule them all.** PostgreSQL is the data layer — for relational data, vectors, caching, pub/sub, scheduling, and more.
4. **No credentials for developers.** Everything is accessed through cluster-internal microservices. Developers connect to `db:5432` and `ai:8080` — no API keys, no connection strings.
5. **Model abstraction layer.** All AI models are accessed through a single in-cluster microservice (like internal Bedrock). Apps never talk to OpenAI, Anthropic, AWS Bedrock, or Ollama directly.
6. **Environment parity.** Dev, test, and prod share the same architecture. Dev just has smaller, replicated Postgres instances.
7. **Namespace sovereignty.** Each app lives in its own namespace with isolated policies, logs, and secrets.
8. **Pre-baked dev containers.** Every namespace ships with a dev container that has every tool a developer needs — no setup, no missing packages.
9. **Shared infrastructure as code.** Platform services are version-controlled, auditable, and deployable.
10. **Developer velocity matters.** The secure path must not feel slower than the insecure one.

---

## FOSS Licensing Policy

**Every component in the stack must satisfy one of:**

| Category | Definition | Examples |
|----------|------------|----------|
| **True FOSS** | OSI-approved open source, no restrictions on use/modification/redistribution | PostgreSQL, Go, Python, Apache-2.0, MIT, BSD, GPL, LGPL, AGPL |
| **Free to Use & Resell** | Free for commercial use, no per-seat/per-cpu fees, you can redistribute | PostgreSQL (PostgreSQL License), Prometheus (Apache 2.0), Grafana (AGPLv3), Vault (BSL-1.1), Redis (BSL-1.1) |
| **Not Allowed** | Requires paid license for production, per-seat fees, or restricts commercial redistribution | Cloud-hosted-only services, "open core" with essential features behind paywall |

### Approval Criteria

When evaluating a new tool for the stack:

1. **License check** — Must be OSI-approved or clearly free for commercial use and redistribution
2. **No SaaS lock-in** — Must be self-hostable (no "only available as managed service")
3. **No per-node/per-CPU pricing** — Must be free regardless of scale
4. **No vendor lock-in** — Data and configuration must be portable to another tool

---

## Environment Model

The platform manages **three environments**, each a full Kubernetes cluster (or namespace group in a shared cluster):

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          SecureAI Forge Environments                        │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │  PROTOTYPE / DEV CLUSTER                                              │  │
│  │                                                                       │  │
│  │  Shared Services (lightweight, shared):                               │  │
│  │  • PostgreSQL 17 — one shared instance, ~8 cores, ~16GB RAM           │  │
│  │    - All apps share this cluster, each gets its own DB                │  │
│  │    - Scaled-down: no HA, no replicas, no pg_partman auto-split        │  │
│  │    - Snapshot on demand, full backup daily (retained 7 days)          │  │
│  │  • OPA Gatekeeper (relaxed policies)                                  │  │
│  │  • Prometheus + Grafana (monitoring)                                  │  │
│  │  • Trivy/Grype (scanning — warning only, no block)                    │  │
│  │  • Harbor/Notary (registry — unsigned images allowed)                 │  │
│  │  • AI Model Proxy (model-proxy:8080)                                  │  │
│  │  • API Gateway (Traefik)                                              │  │
│  │  • Service Mesh (Linkerd — lightweight for dev)                       │  │
│  │                                                                       │  │
│  │  Per-App Namespaces (auto-created on `forge init`):                   │  │
│  │  • Each app gets a namespace with:                                    │  │
│  │    - App pods + sidecars                                              │  │
│  │    - Dev container (full toolchain, see below)                        │  │
│  │    - Relaxed network policies (allow all intra-NS)                    │  │
│  │    - Small resource quotas (2 CPU, 4GB RAM per app)                   │  │
│  │                                                                       │  │
│  │  Policy: WARNING mode. No blocks. Scans are informational.            │  │
│  │  Speed > compliance.                                                   │  │
│  └───────────────────────────────────────────────────────────────────────┘  │
│                                                                             │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │  TEST / STAGING CLUSTER                                                │  │
│  │                                                                       │  │
│  │  Shared Services (medium, shared):                                    │  │
│  │  • PostgreSQL 17 — 3-node Patroni HA, ~16 cores, ~32GB RAM           │  │
│  │    - Streaming replication (2 replicas)                               │  │
│  │    - pg_partman auto-partitioning enabled                             │  │
│  │    - Full backup every 4 hours (retained 30 days)                     │  │
│  │    - Point-in-time recovery enabled                                   │  │
│  │  • OPA Gatekeeper (standard policies)                                 │  │
│  │  • Prometheus + Grafana                                               │  │
│  │  • Trivy/Grype (scanning — blocks critical/high CVEs)                │  │
│  │  • Harbor/Notary (image signing required)                             │  │
│  │  • AI Model Proxy (same models as dev, but with evaluation gating)    │  │
│  │  • API Gateway (Traefik)                                              │  │
│  │  • Service Mesh (Linkerd or Istio)                                    │  │
│  │                                                                       │  │
│  │  Per-App Namespaces:                                                  │  │
│  │  • Full resource quotas (4 CPU, 8GB RAM per app)                      │  │
│  │  • Standard network policies                                          │  │
│  │  • Dev container + additional test tooling                            │  │
│  │                                                                       │  │
│  │  Policy: ENFORCE mode. Scan gates active.                             │  │
│  │  Pre-ATO validation.                                                   │  │
│  └───────────────────────────────────────────────────────────────────────┘  │
│                                                                             │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │  PRODUCTION CLUSTER                                                    │  │
│  │                                                                       │  │
│  │  Shared Services (full, hardened):                                    │  │
│  │  • PostgreSQL 17 — 3-node Patroni HA, ~32 cores, ~64GB+ RAM          │  │
│  │    - Streaming replication (2 synchronous replicas)                   │  │
│  │    - pg_partman, pgaudit, all extensions                              │  │
│  │    - Continuous WAL archiving (pgBackRest)                            │  │
│  │    - Point-in-time recovery                                           │  │
│  │    - Connection pooling (PgBouncer)                                   │  │
│  │  • Sealed Secrets / Vault                                             │  │
│  │  • OPA Gatekeeper (strict policies)                                   │  │
│  │  • Prometheus + Grafana                                               │  │
│  │  • Trivy/Grype (full scanning, zero tolerance)                        │  │
│  │  • Harbor/Notary (image signing mandatory)                            │  │
│  │  • AI Model Proxy (production model routing, rate limiting)           │  │
│  │  • API Gateway (nginx or Traefik)                                     │  │
│  │  • Service Mesh (Istio for mature policy controls)                    │  │
│  │                                                                       │  │
│  │  Per-App Namespaces:                                                  │  │
│  │  • Full resource quotas (8 CPU, 16GB RAM per app)                     │  │
│  │  • Strict network policies (default-deny)                             │  │
│  │  • Pod Security Standards: Restricted                                 │  │
│  │  • Audit logging to compliance store                                  │  │
│  │                                                                       │  │
│  │  Policy: STRICT ENFORCE. All gates active.                            │  │
│  │  RMF-accredited.                                                       │  │
│  └───────────────────────────────────────────────────────────────────────┘  │
│                                                                             │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │  CI/CD PIPELINE (shared or dedicated runners)                          │  │
│  │  • Build agents with approved base images                             │  │
│  │  • Scan agents (Trivy, Grype)                                         │  │
│  │  • Deploy agents (kubectl, Helm, Kustomize)                           │  │
│  │  • Runs against all three environments                                │  │
│  └───────────────────────────────────────────────────────────────────────┘  │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Environment Comparison

| Feature | Prototype/Dev | Test/Staging | Production |
|---------|--------------|--------------|------------|
| **PostgreSQL nodes** | 1 (no HA) | 3 (Patroni HA) | 3 (Patroni HA, sync replicas) |
| **PostgreSQL CPU/RAM** | 8 cores / 16 GB | 16 cores / 32 GB | 32+ cores / 64+ GB |
| **Replication** | None | Streaming (2 replicas) | Streaming sync (2 replicas) |
| **Backups** | Daily, 7-day retention | Every 4h, 30-day retention | Continuous WAL, 90+ day retention |
| **OPA policies** | Warning only | Enforce (standard) | Enforce (strict) |
| **Scan gates** | Info only | Block critical/high | Block any CVE |
| **Image signing** | Not required | Required | Required |
| **Network policies** | Allow all intra-NS | Standard | Default-deny |
| **Resource quotas** | 2 CPU / 4 GB per app | 4 CPU / 8 GB per app | 8 CPU / 16 GB per app |
| **AI model access** | Local Ollama + sandboxed cloud | Evaluated cloud models | Approved cloud models only |
| **Audit logging** | Basic | Standard | Full pgaudit + compliance store |
| **Policy mode** | WARNING | ENFORCE | STRICT |

### Environment Promotion

```
Dev → Test → Prod

Promotion is NOT a copy. It's a pipeline-triggered rebuild:

1. Developer marks PR as ready for staging: forge promote --to staging
2. Pipeline triggers: build fresh image, run full scan, deploy to test NS
3. Automated tests run (unit, integration, LLM eval)
4. If tests pass: forge promote --to production
5. Pipeline rebuilds from production-locked commit, runs strict scan, deploys
6. Manual approval gate (security lead signoff) before go-live
```

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        SecureAI Forge Platform                              │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌──────────────────┐    ┌──────────────────────────────────────────────┐   │
│  │  Developer CLI   │    │          Forge Control Plane                 │   │
│  │  (CLI / VS Code) │───▶│  (Kubernetes Operator)                       │   │
│  └──────────────────┘    │                                              │   │
│       ▲                  │  ┌─────────┐ ┌─────────┐ ┌──────────────┐    │   │
│       │                  │  │  Git    │ │ Pipeline│ │ Policy       │    │   │
│       │                  │  │  Source │ │ Engine  │ │ Engine       │    │   │
│       │                  │  └─────────┘ └─────────┘ └──────────────┘    │   │
│       │                  │                                              │   │
│       │                  │  ┌──────────────────────────────────────┐    │   │
│       │                  │  │    Policy & Approval Engine          │    │   │
│       │                  │  │  • Approved library registry         │    │   │
│       │                  │  │  • Secret management                 │    │   │
│       │                  │  │  • SBOM & scan gate                  │    │   │
│       │                  │  │  • AI model registry & routing       │    │   │
│       │                  │  │  • Identity mapping (SSO → RBAC)     │    │   │
│       │                  │  │  • ABAC policy engine (OPA Rego)     │    │   │
│       │                  │  │  • JIT access management             │    │   │
│       │                  │  │  • Data classification registry      │    │   │
│       │                  │  └──────────────────────────────────────┘    │   │
│       │                  └──────────────────────────────────────────────┘   │
│       │                                                                     │
│  ┌────┴────────────────────────────────────────────────────────────────┐    │
│  │                        Environment Clusters                         │    │
│  │                                                                       │    │
│  │  ┌────────────────────────────────────────────────────────────────┐  │    │
│  │  │  Shared Services (across all environments)                    │  │    │
│  │  │                                                                │  │    │
│  │  │  ┌──────────────────────────────────────────────────────────┐ │  │    │
│  │  │  │  POSTGRESQL 17 — The One Database (scaled per env)       │ │  │    │
│  │  │  │  • Relational, vector (pgvector), cache, queues (pgmq),  │ │  │    │
│  │  │  │    scheduling (pg_cron), HTTP (pg_net), FTS, JSONB,     │ │  │    │
│  │  │  │    encryption (pgcrypto), JWT (pgjwt), audit (pgaudit), │ │  │    │
│  │  │  │    performance (pg_stat_statements), partitioning (pg_partman) │
│  │  │  └──────────────────────────────────────────────────────────┘ │  │    │
│  │  │                                                                │  │    │
│  │  │  ┌──────────────────────────────────────────────────────────┐ │  │    │
│  │  │  │  MODEL PROXY — Internal Bedrock                          │ │  │    │
│  │  │  │  • Single endpoint: model-proxy:8080                     │ │  │    │
│  │  │  │  • All AI/LLM access through proxy — no credentials      │ │  │    │
│  │  │  │  • Routes to: Ollama, OpenAI, Anthropic, AWS Bedrock    │ │  │    │
│  │  │  │  • Rate limiting, request logging, cost tracking         │ │  │    │
│  │  │  │  • Guardrail injection: safety filters at proxy layer    │ │  │    │
│  │  │  │  • Request transformation: standardizes all model APIs   │ │  │    │
│  │  │  │  • App auth via K8s service account — no API keys        │ │  │    │
│  │  │  └──────────────────────────────────────────────────────────┘ │  │    │
│  │  │                                                                │  │    │
│  │  │  • Sealed Secrets / Vault (secrets at rest)                  │  │    │
│  │  │  • Prometheus + Grafana (monitoring)                         │  │    │
│  │  │  • OPA Gatekeeper / Kyverno (policy)                         │  │    │
│  │  │  • Trivy / Grype (scanning)                                  │  │    │
│  │  │  • Harbor / Notary (image registry)                          │  │    │
│  │  │  • Gateway API Microservice — simple REST for CLI/VS Code    │  │    │
│  │  │    - /gateway/deploy, /gateway/status, /gateway/permissions  │  │    │
│  │  │    - /gateway/abac-check, /gateway/request-access            │  │    │
│  │  │    - /gateway/models                                         │  │    │
│  │  │  • Gateway API Microservice — simple REST for CLI/VS Code    │  │    │
│  │  │    - /gateway/deploy, /gateway/status, /gateway/permissions  │  │    │
│  │  │    - /gateway/abac-check, /gateway/request-access            │  │    │
│  │  │  • API Gateway (nginx / Traefik Ingress)                     │  │    │
│  │  │    - OIDC authentication middleware                           │  │    │
│  │  │    - ABAC middleware (evaluates user claims vs resource class)│  │    │
│  │  │    - Rate limiting, API versioning, CORS                     │  │    │
│  │  │    - Egress filtering (default-deny, model-proxy only)       │  │    │
│  │  │  • Service Mesh (Istio or Linkerd — mTLS only)               │  │    │
│  │  │  • DNS Filtering (CoreDNS — approved domains only)           │  │    │

│  │  │  • DNS Filtering (CoreDNS — approved domains only)           │  │    │
│  │  └────────────────────────────────────────────────────────────────┘  │    │
│  │                                                                       │    │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌────────────┐            │    │
│  │  │ App-1 NS │  │ App-2 NS │  │ App-3 NS │  │ App-N NS   │            │    │
│  │  │          │  │          │  │          │  │            │            │    │
│  │  │ Custom   │  │ Custom   │  │ Custom   │  │ Custom     │            │    │
│  │  │ AI App   │  │ AI App   │  │ AI App   │  │ AI App     │            │    │
│  │  │ + side-  │  │ side-    │  │ side-    │  │ side-      │            │    │
│  │  │ cars     │  │ cars     │  │ cars     │  │ cars       │            │    │
│  │  │ + dev    │  │ dev      │  │ dev      │  │ dev        │            │    │
│  │  │ container│  │ container│  │ container│  │ container  │            │    │
│  │  └──────────┘  └──────────┘  └──────────┘  └────────────┘            │    │
│  └─────────────────────────────────────────────────────────────────────────┘    │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## The AI Model Proxy Microservice

**This is a critical design pattern.** Apps never talk to OpenAI, Anthropic, AWS Bedrock, local Ollama, or any model provider directly. Everything goes through the in-cluster `model-proxy` microservice.

### How It Works

```
App Pod                          Model Proxy                    External Providers
─────────                        ─────────────                    ────────────────

┌──────────────┐  HTTPS/mTLS    ┌──────────────────────┐        ┌─────────────┐
│ my-app-pod   │ ────────────▶ │ model-proxy:8080      │ ──────▶ │ OpenAI      │
│              │   no keys      │                      │ ──────▶ │ Anthropic   │
│  req:        │               │  • Model registry    │ ──────▶ │ AWS Bedrock │
│  POST /v1/   │               │  • Rate limiting     │ ──────▶ │ Ollama      │
│  chat/completions │         │  • Request logging   │        │ (dev)       │
│  { model:    │               │  • Cost tracking     │        └─────────────┘
│    "gpt-4" } │               │  • Guardrails        │
└──────────────┘               │  • K8s service auth  │
                               └──────────────────────┘
```

### What the Model Proxy Does

| Capability | Description |
|------------|-------------|
| **Model registry** | Declarative list of approved models per environment. Dev can use local Ollama + any model. Prod only approved models. |
| **Request transformation** | Standardizes all model APIs to a common internal format. Apps always call `POST /v1/chat/completions` regardless of provider. |
| **Credential management** | API keys stored in Vault/Sealed Secrets. Proxy injects them. Apps never see them. |
| **Rate limiting** | Per-app, per-model rate limits enforced at proxy. Prevents runaway token costs. |
| **Request logging** | Every AI request logged: model, tokens in/out, latency. Required for compliance audit. |
| **Cost tracking** | Tracks token usage per app per model. Monthly cost reports. |
| **Guardrail injection** | Pre/post-processing for safety: input filtering, output validation, PII detection. |
| **Response caching** | Cache identical requests to reduce cost and latency. |
| **Fallback routing** | If primary model is rate-limited or down, route to secondary automatically. |
| **In-cluster auth** | Apps authenticate via K8s service account. No API keys needed. |

### Model Registry Example

```yaml
apiVersion: forge.sh/v1
kind: ModelRegistry
spec:
  environments:
    dev:
      models:
        - name: local-llama3.1-8b
          provider: ollama
          endpoint: http://ollama:11434
          enabled: true
        - name: gpt-4o
          provider: openai
          enabled: true  # sandboxed for dev
        - name: claude-sonnet-4
          provider: anthropic
          enabled: true  # sandboxed for dev
    staging:
      models:
        - name: gpt-4o
          provider: openai
          enabled: true
        - name: claude-sonnet-4
          provider: anthropic
          enabled: true
          rate_limit: 1000 req/min
    production:
      models:
        - name: gpt-4o
          provider: openai
          enabled: true
          rate_limit: 500 req/min
        - name: claude-sonnet-4
          provider: anthropic
          enabled: true
          rate_limit: 500 req/min
        - name: gpt-4o-mini
          provider: openai
          enabled: true  # cost-effective fallback
```

### How Apps Use It

```python
# App code — no credentials, no model provider specific code
import httpx

# Always the same endpoint, same format
response = httpx.post(
    "http://model-proxy:8080/v1/chat/completions",
    json={
        "model": "gpt-4o",              # registered model name
        "messages": [{"role": "user", "content": "Hello"}],
        "temperature": 0.7,
    },
    timeout=30.0,
)
# Auth is automatic via K8s service account — app never handles keys
```

```python
# RAG pattern: embedding + vector search + LLM — all in-cluster
import httpx, psycopg2

# 1. Embed the user query via proxy
embed_response = httpx.post(
    "http://model-proxy:8080/v1/embeddings",
    json={"model": "text-embedding-3-small", "input": user_query},
)
query_embedding = embed_response.json()["data"][0]["embedding"]

# 2. Vector search in shared Postgres
conn = psycopg2.connect("postgresql://app-alpha-db/postgres")  # no keys!
cursor = conn.cursor()
cursor.execute("""
    SELECT content, similarity
    FROM vectors.document_embeddings
    ORDER BY embedding <=> %s LIMIT 5
""", (query_embedding,))
context_docs = cursor.fetchall()

# 3. Build prompt with context, send to LLM via proxy
prompt = build_rag_prompt(user_query, context_docs)
llm_response = httpx.post(
    "http://model-proxy:8080/v1/chat/completions",
    json={"model": "claude-sonnet-4", "messages": [{"role": "user", "content": prompt}]},
)
```

### Environment-Specific Model Routing

| Environment | Default Model Source | External Access | Notes |
|-------------|---------------------|-----------------|-------|
| **Dev** | Ollama (local GPU node) | Sandboxed, rate-limited, logged | Free model development, no cloud costs |
| **Staging** | Approved cloud models only | Controlled, rate-limited, cost-tracked | Real model behavior testing |
| **Production** | Approved cloud models | Strictly controlled, full audit trail | Compliance-required models only |

---

## The Postgres-Centric Stack

PostgreSQL is the data layer for everything. One database instance replaces Redis, Pinecone, Elasticsearch, MongoDB, RabbitMQ, and Celery through extensions.

### Extension Usage Map

| Need | Old Stack | New (Postgres) | Extension |
|------|-----------|----------------|-----------|
| Relational data | PostgreSQL | PostgreSQL (core) | — |
| Vector search | Pinecone / Weaviate / Milvus | PostgreSQL + pgvector | pgvector |
| Caching | Redis / Memcached | PostgreSQL + UNLOGGED tables + shared buffers | (core) |
| Message queue | RabbitMQ / AWS SQS | PostgreSQL + pgmq | pgmq |
| Pub/Sub | Redis Pub/Sub | PostgreSQL (native NOTIFY/LISTEN) | (core) |
| Scheduled jobs | Celery Beat / cron | PostgreSQL + pg_cron | pg_cron |
| HTTP / webhooks | External service | PostgreSQL + pg_net | pg_net |
| Full-text search | Elasticsearch | PostgreSQL + tsvector + pg_trgm | pg_trgm |
| JSON document store | MongoDB | PostgreSQL + jsonb + GIN indexes | (core) |
| Encryption/hashing | External KMS | PostgreSQL + pgcrypto | pgcrypto |
| JWT auth | App-level or Auth0 | PostgreSQL + pgjwt | pgjwt |
| Audit logging | External APM | PostgreSQL + pgaudit | pgaudit |
| Performance monitoring | External APM | PostgreSQL + pg_stat_statements | pg_stat_statements |
| Auto-partitioning | Manual / external tool | PostgreSQL + pg_partman | pg_partman |
| Hierarchical data | MongoDB / Neo4j | PostgreSQL + ltree | ltree |
| UUID generation | App-level | PostgreSQL + uuid-ossp | uuid-ossp |
| Fuzzy matching | Elasticsearch | PostgreSQL + fuzzystrmatch | fuzzystrmatch |
| Large objects | File system / S3 | PostgreSQL + lo | lo |
| Case-insensitive text | App-level | PostgreSQL + citext | citext |
| Cubes / multi-dim | Custom | PostgreSQL + cube | cube |
| Int ranges / segments | Custom | PostgreSQL + isn, seg | isn, seg |
| Text normalization | App-level | PostgreSQL + unaccent | unaccent |
| Table functions | Custom SQL | PostgreSQL + tablefunc | tablefunc |
| GIN support for btree | Custom | PostgreSQL + btree_gin, btree_gist | btree_gin, btree_gist |
| H-store (key-value) | Redis | PostgreSQL + hstore | hstore |
| Change notifications | Custom pub/sub | PostgreSQL + tcn | tcn |

### When to Add a Specialized Service

Postgres-first doesn't mean Postgres-only. The policy engine can approve specialized services for:

- **Throughput:** >50k msg/sec on queues (use Kafka)
- **Vector scale:** >1B embeddings with sub-millisecond latency (use Milvus/Weaviate)
- **Log analysis:** >10TB unstructured logs (use Elasticsearch)
- **Event streaming:** complex multi-consumer topology with replay (use Kafka)

These are **exceptions**, not defaults. Each requires security team approval.

---

## Namespace Model

### Shared Services Namespace (per environment)

Platform-wide infrastructure. Not managed by developers.

| Service | Purpose | Hardening |
|---------|---------|-----------|
| **PostgreSQL 17** | Everything data — relational, vector, cache, queues, scheduling, FTS, encryption | Encrypted at rest, TLS, PgBouncer, RLS, pgaudit |
| **Model Proxy** | In-cluster AI model access — single endpoint, no credentials needed | mTLS from apps, rate limiting, request logging, guardrails |
| **Sealed Secrets / Vault** | Secret management at rest | Keys rotated, access audited |
| **Prometheus + Grafana** | Monitoring & alerting | Read-only from app namespaces |
| **OPA Gatekeeper / Kyverno** | Admission control | Enforces pod security, network policies, resource limits |
| **Trivy / Grype** | Image & SBOM scanning | Runs in pipeline |
| **Harbor / Notary** | Container registry | Image signing, vulnerability gating |
| **API Gateway / Ingress** | Ingress routing, rate limiting, auth | All external traffic gated |
| **Service Mesh** | mTLS, traffic policy, observability | Zero-trust by default |

### Per-App Namespaces

Each application gets its own namespace with:

- **Pod Security Standards:** Restricted (prod), Baseline (dev)
- **Network Policies:** Default-deny (prod), allow all intra-NS (dev)
- **Resource Quotas:** CPU, memory, storage limits (scale per environment)
- **Service Accounts:** Least-privilege RBAC, no cluster-admin
- **Secret Mounts:** Only app-specific secrets injected
- **Audit Logging:** All actions logged to shared observability stack
- **Dev Container:** Pre-baked with full toolchain (see below)

### Shared PostgreSQL Schema Model

```
PostgreSQL Instance (shared-services NS, scaled per environment)
├── Database: platform (infrastructure / model registry / cost tracking)
├── Database: app-alpha
│   ├── Schema: public (app data)
│   ├── Schema: vectors (pgvector embeddings)
│   ├── Schema: queues (pgmq queues)
│   └── Schema: audit (pgaudit logs)
├── Database: app-beta
│   ├── Schema: public
│   ├── Schema: vectors
│   ├── Schema: queues
│   └── Schema: audit
└── Database: app-gamma
    ...
```

Each app gets its own database on the shared PostgreSQL cluster. Row-level security + schema isolation provides multi-tenancy.

---

## Dev Container — The Pre-Baked Development Environment

When a developer runs `forge init my-app --env dev`, the platform automatically creates the app namespace and deploys a **dev container** alongside the app pods. This container has every tool a developer needs — no manual setup, no missing packages, no credential configuration.

### Dev Container Image

```dockerfile
# forge/dev:2026.5.23
FROM forge/base:2026.5.23-hardened

# Languages & runtimes
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3.12 python3.12-venv python3.12-dev \
    go1.23 golang-go \
    nodejs npm \
    && rm -rf /var/lib/apt/lists/*

# AI/ML tooling
RUN pip install --no-cache-dir \
    torch torchvision torchaudio \
    numpy pandas scikit-learn \
    fastapi uvicorn pydantic sqlalchemy \
    langchain langchain-core \
    psycopg2-binary httpx \
    && rm -rf /root/.cache

# Development tools
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl git jq yq \
    postgresql-client \
    openssl \
    vim less htop tmux \
    && rm -rf /var/lib/apt/lists/*

# Forge CLI (bundled)
COPY forge /usr/local/bin/forge
RUN forge version

# Kubectl + Helm + Kustomize
COPY kubectl /usr/local/bin/kubectl
COPY helm /usr/local/bin/helm
COPY kustomize /usr/local/bin/kustomize

# Trivy (for local scans in dev)
COPY trivy /usr/local/bin/trivy

# Pre-configured: Forge CLI already knows how to talk to the cluster
# Forge CLI auto-discovers:
#   - model-proxy endpoint (model-proxy.shared-services.svc.cluster.local:8080)
#   - postgres connection (via k8s service, no credentials needed)
#   - pipeline endpoint (pipeline-engine.shared-services.svc.cluster.local)
```

### What's In The Dev Container

| Category | Tools |
|----------|-------|
| **Languages** | Python 3.12, Go 1.23, Node.js 22 |
| **AI/ML** | PyTorch, numpy, pandas, scikit-learn, FastAPI, LangChain, psycopg2, httpx |
| **Dev Tools** | git, curl, jq, yq, vim, less, htop, tmux |
| **K8s** | kubectl, helm, kustomize, forge CLI |
| **DB** | PostgreSQL client (psql) |
| **Scanning** | Trivy (local image scan before pushing) |
| **Crypto** | openssl |

### Dev Container Features

- **Auto-configuration:** Forge CLI inside the container auto-discovers cluster endpoints. No `.env` files, no config files.
- **K8s access:** kubectl is pre-authenticated via K8s service account. `kubectl get pods` just works.
- **Forge CLI integration:** `forge status`, `forge logs`, `forge db` all work from inside the container.
- **Shared filesystem:** The container mounts the app source code as a volume, so edits outside the container (in VS Code Remote) are reflected immediately.
- **Local model access:** If Ollama is running on a GPU node, the dev container can access it for local inference testing.

### How Development Works

```bash
# Developer opens the dev container (VS Code Dev Containers / forge shell)
forge shell --app my-app --env dev
# → Opens shell inside the dev container

# Inside the container, everything just works:
python src/main.py          # FastAPI app — connects to db:5432, ai:8080
python -m pytest tests/     # Run tests
trivy image my-app:latest   # Local scan before push
forge build                 # Build image to dev registry
forge deploy --env dev      # Deploy to dev

# VS Code Remote — edit files on host, dev container has full toolchain
# Database queries run from within the container
psql -h postgres.shared-services.svc.cluster.local -U app-alpha -d postgres

# AI calls from within the container
httpx.post("http://model-proxy.shared-services.svc.cluster.local:8080/v1/chat/completions")
```

---

## Identity & Access Management

SecureAI Forge **consumes identity** from an existing SSO provider (OIDC or SAML). The platform does not manage user accounts, passwords, or MFA — it trusts the SSO provider's assertions and maps them to platform permissions.

### Identity Flow

```
User authenticates → SSO Provider (OIDC/SAML) → SSO returns claims
                                                    │
User clicks "forge deploy"                         ▼
    │                                          SSO claims:
    ▼                                          { "sub": "...",
Forge CLI (authenticated via SSO)              "groups": ["platform-engineers"],
    │                                          "clearance": "confidential",
    ▼                                          "department": "engineering",
Forge API Gateway                              "project": "project-x",
    │                                          "mfa_verified": true }
    ▼
OAuth2 / SAML assertion attached to request
    │
    ▼
OPA Gatekeeper + ABAC middleware evaluate claims
    │
    ▼
Decision: allow / deny / escalate
```

### RBAC Model (Role-Based Access Control)

Users are automatically mapped to platform roles based on **SSO group membership**. No user database needed.

| SSO Group Claim | Platform Role | Access |
|-----------------|---------------|--------|
| `developers` (no other groups) | `developer` | Dev + staging namespaces only. Can deploy, view logs, run `forge shell`. Cannot touch shared services. |
| `platform-engineers` | `platform-engineer` | Full access to dev/staging/prod namespaces. Can manage shared services, promote apps, manage pipeline config. |
| `security-team` | `security-admin` | Audit log access, policy review, can override gates, manage approval requests, review compliance status. |
| `viewers` (default for all SSO users) | `viewer` | Read-only access to all environments. Can view logs, metrics, compliance status. Cannot deploy or modify anything. |

### Attribute-Based Access Control (ABAC)

RBAC handles **what you are**. ABAC handles **what you can do right now**, based on SSO attributes evaluated by OPA policies at admission time and by the gateway at request time.

#### SSO Attribute Mapping to Gates

| Attribute | Gate Controlled | Example Policy |
|-----------|-----------------|----------------|
| `clearance` | Which environments can be deployed to / accessed | `clearance >= "confidential"` → can deploy to prod |
| `department` | Which namespaces/services can be accessed | `department == "security-team"` → pgaudit access |
| `project` | Resource tagging and cost allocation | All resources tagged `project: <value>` |
| `mfa_verified` | Access to sensitive operations | Must be `true` for prod promotions, policy changes |
| `time_of_day` | When actions can happen | No prod changes between 00:00-06:00 |
| `source_ip` | Where actions can originate from | Must be on corporate network or VPN |

#### OPA Policy Example

When a deploy is triggered, the pipeline attaches SSO attributes as annotations on the deployment:

```yaml
metadata:
  annotations:
    forge.sh/developer-claims: |-
      {"department":"engineering","clearance":"confidential","project":"project-x","mfa_verified":true}
    forge.sh/environment: "production"
```

OPA Gatekeeper evaluates Rego policies against those annotations:

```rego
# Production deployments require MFA-verified identity
allow_prod_deployment[msg] {
  input.review.object.kind == "Deployment"
  input.review.object.metadata.annotations["forge.sh/environment"] == "production"
  not input.review.object.metadata.annotations["forge.sh/mfa_verified"] == "true"
  msg := "Production deployments require MFA-verified identity"
}

# Clearance gate — confidential or higher required for prod
allow_prod_access[msg] {
  clearance := input.review.object.metadata.annotations["forge.sh/clearance"]
  clearance != "confidential"
  clearance != "top-secret"
  input.review.object.metadata.annotations["forge.sh/environment"] == "production"
  msg := sprintf("Insufficient clearance (%v) for production access", [clearance])
}
```

#### Gateway ABAC Middleware

Runtime access control (not just admission) is enforced at the API gateway. The gateway evaluates ABAC policies before routing requests to apps:

```
GET /api/v1/data
  User claims: clearance = "public", department = "engineering"
  Resource classification: CUI
  → Gateway policy: resource.classification > user.clearance → 403 Forbidden
  → Header X-Gateway-Decision: denied
```

Apps don't implement auth logic. They trust that the gateway already validated the request. The `X-User-Clearance` and `X-Resource-Classification` headers are passed to the gateway for evaluation.

### Just-In-Time (JIT) Access

No one has persistent production access. Platform engineers and developers must **request** it.

```bash
# Request temporary prod access
forge access request --namespace prod/my-app --duration 4h --reason "debugging production issue"

# Response: request created, routed to security-admin for approval
# Security admin reviews via: forge access list --pending
# Approve: forge access approve --request req_abc123

# K8s rolebinding created for 4 hours, auto-revoked
# All actions logged to audit trail
```

JIT access:
- Is **time-limited** and auto-revoked
- Requires **security-admin approval**
- Logs **every action** taken during the window
- Can be **revoked early** by any security-admin
- Shows **what the approver saw** (reason, request context)

### Session & Authentication Policy

| Setting | Value |
|---------|-------|
| Auth method | OIDC/SAML (consumed from SSO provider) |
| MFA | Enforced by SSO provider (platform trusts assertion) |
| Session timeout | 15 min idle (prod), 30 min idle (dev/staging) |
| Token refresh | Automatic via SSO provider |
| User provisioning | Automatic — any SSO-authenticated user gets `viewer` role |
| Password management | Not applicable — platform trusts SSO |

---

## Data Classification & Handling

Regulated environments require knowing **what data is in the system** and **how it must be protected**. The platform uses a **declarative classification model** — apps declare their data classification, and the platform enforces policies based on that declaration.

### Data Classification Tiers

| Tier | Definition | Examples | Encryption Requirement |
|------|------------|----------|----------------------|
| `public` | No restrictions | Public documentation, logs without PII | None |
| `internal` | Internal use only | Configuration, internal API responses | TLS in transit |
| `confidential` | Sensitive business data | Business logic, proprietary algorithms | TLS + pgcrypto for storage |
| `CUI` | Controlled Unclassified Information | PII, PHI, financial data | TLS + pgcrypto + key rotation |
| `classified` | Government classified | (future) | Physical isolation, out of scope for Phase 1 |

### How Classification Works

Apps declare their data classification in `forge.yaml` per data source:

```yaml
# forge.yaml
spec:
  data:
    - table: users
      classification: CUI
      fields:
        ssn: { type: string, classification: CUI, encrypted: true }
        email: { type: string, classification: confidential }
        public_profile: { type: string, classification: public }
    - table: internal_config
      classification: internal
    - table: logs
      classification: internal
      auto_expire: 90d
```

The platform uses these declarations to:
- **Enforce encryption** (pgcrypto for confidential/CUI)
- **Apply access policies** (ABAC checks at gateway)
- **Generate SSP documentation** (auto-maps data to control requirements)
- **Flag unauthorized exports** (policy gate on data export operations)
- **Schedule retention/purge** (pg_cron jobs based on `auto_expire`)

### Encryption Architecture

Two layers of encryption:

1. **Application-level encryption (pgcrypto):** Apps encrypt sensitive columns using pgcrypto functions (`pgp_sym_encrypt`, `digest`). The encryption key is managed by the app.

2. **Key-at-rest encryption:** The pgcrypto keys used by apps are themselves encrypted. The **root keys** live in Vault's Transit Engine (production) or Sealed Secrets (dev/staging). This means:
   - If an attacker gets into Postgres, they get encrypted data but not the keys
   - If an attacker gets the pgcrypto keys from the app, they're encrypted at rest in Vault/Sealed Secrets
   - Key rotation is automatic via Vault transit engine

```
App encrypts column with: key_v1 (stored in pgcrypto key table)
  │
key_v1 is encrypted by: Vault Transit Engine → master_key_1
  │
master_key_1 is stored: Vault's physical storage (encrypted at rest, key rotation supported)
```

### Data Residency

- All data stays **inside the cluster**
- Data exports require **security-admin approval** + ABAC clearance check
- **No external data transfer** without explicit policy exception
- PostgreSQL clusters are deployed in approved regions/availability zones

### Data Retention & Deletion

Retention is declared per data source in `forge.yaml`:

```yaml
spec:
  data:
    - table: logs
      classification: internal
      retention: 90d
      deletion: automatic    # pg_cron purge job
    - table: users
      classification: CUI
      retention: permanent   # keep until user deletion
      deletion: right-to-be-forgotten  # DELETE with audit trail
```

The platform:
- Creates **pg_cron purge jobs** automatically based on retention policies
- Logs all deletions to **pgaudit** for compliance
- Supports **right-to-be-forgotten** patterns with audit trail
- Generates **deletion confirmation** for data subject requests

---

## Networking & Zero Trust

All networking follows a **default-deny, explicitly-allow** model. Zero trust is enforced at every layer.

### Egress Filtering

**Default: deny all egress.** No app can reach external endpoints unless explicitly allowed by platform policy.

| What Can Egress | How It's Allowed |
|-----------------|------------------|
| `model-proxy` (internal) | Always allowed (same cluster) |
| Approved external APIs | Platform team adds egress rule per app |
| Package registries (PyPI, npm, Go proxy) | Platform-managed registry proxy |
| Container registries (Harbor) | Platform-managed registry |
| NTP/DNS (infrastructure) | Allowed for all pods |

If an app needs to call an external API (not the model proxy), the **platform team adds an egress rule**. Apps cannot self-serve this.

```yaml
# Example: allow my-app to reach api.example.com
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: my-app-egress-api-example
  namespace: app-alpha
spec:
  podSelector:
    matchLabels:
      app: my-app
  egress:
    - to:
        - ipBlock:
            cidr: 203.0.113.0/24  # api.example.com resolved
      ports:
        - protocol: TCP
          port: 443
```

### Ingress Authentication

All external traffic is authenticated via the **API gateway with OIDC middleware**:

- Users authenticate through SSO at the gateway level
- Gateway passes authenticated user context to apps via headers:
  - `X-User-Id`: User's unique identifier
  - `X-User-Email`: User's email
  - `X-User-Roles`: Comma-separated roles
  - `X-User-Clearance`: User's clearance level
  - `X-User-Project`: User's project context
- Apps **trust the gateway** — they don't implement auth themselves
- API keys are managed by the platform for service-to-service auth

### DNS Security

- DNS filtering at the **cluster level** via CoreDNS policies
- Only **approved domains** can be resolved by app pods
- Unapproved domain resolution returns NXDOMAIN
- Platform team manages the allowlist

### API Gateway Policies

| Policy | Description |
|--------|-------------|
| **Authentication** | OIDC/SAML via gateway middleware (keycloak, oidc-proxy, or similar FOSS solution) |
| **Rate limiting** | Per-consumer rate limits (configurable per app) |
| **API versioning** | Path-based versioning (`/v1/`, `/v2/`) managed by gateway |
| **Request transformation** | Normalize paths, add headers, strip sensitive data |
| **CORS** | Configurable per app, default-deny |
| **TLS termination** | Gateway handles TLS; internal traffic is mTLS via service mesh |

### Service Mesh (mTLS Only)

The service mesh handles **internal service-to-service communication**:
- mTLS between all pods in the cluster
- No app code changes needed
- Traffic between namespaces is blocked unless network policy allows it
- Observability (request metrics, latency, error rates) built in

---

## Model Security

The model proxy is the gatekeeper for all AI model access. Beyond credential management, it enforces **model-specific security policies**.

### Model Output Validation

The proxy inspects model output for **PII patterns** and **sensitive data** using configurable regex patterns:

| Pattern Type | Examples | Action |
|-------------|----------|--------|
| PII (SSN) | `\d{3}-\d{2}-\d{4}` | Flag in audit log, configurable per-app policy |
| PII (Credit Card) | `\d{4}-\d{4}-\d{4}-\d{4}` | Flag in audit log |
| PII (Email) | `[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}` | Flag in audit log |
| Sensitive keywords | `CONFIDENTIAL`, `INTERNAL USE ONLY` | Flag in audit log |
| Prompt injection in output | Known injection patterns | Flag, never auto-block |

The proxy sets `output_flagged: true` in the response metadata. The **app decides** what to do with flagged output — the proxy logs it for audit.

### Prompt Injection Defense

Two-layer defense:

1. **Proxy layer (automatic):** Detects known prompt injection patterns in incoming prompts:
   - Ignore/instruction override patterns ("Ignore previous instructions...", "System: you are now...")
   - Role-playing injection ("You are DAN...", "Pretend you're a...")
   - Encoding evasion (base64-encoded injection, unicode obfuscation)
   - Sets `is_safe: true/false` in response metadata

2. **App layer (developer-controlled):** Apps can implement additional sanitization. The proxy provides the `is_safe` flag but doesn't auto-block.

```
App → POST /v1/chat/completions
      body: { "messages": [{ "role": "user", "content": "..." }] }

Model Proxy → Analyzes prompt for injection patterns
              → Sets is_safe: true
              → Routes to model
              → Returns: { "content": "...", "is_safe": true, "output_flagged": false }
```

### Data Exfiltration Prevention

The proxy scans **both input and output** for sensitive data patterns. If data exfiltration is detected (e.g., PII being sent to an external model), the request is logged and flagged. The proxy can be configured to:
- **Log only** (default for dev)
- **Warn** (default for staging)
- **Block** (configurable for production per model)

```
Production config for CUI data:
  model: gpt-4o
  block_cui_in_output: true   # Block if model output contains CUI patterns
  log_all_cui_in_output: true # Always log CUI in output
```

### Model Integrity

For **local Ollama models**, the platform verifies model integrity:
- Models are downloaded from an **approved model registry** (platform-managed)
- Each model has a **SHA256 hash** stored in the model registry
- On load, the proxy **hash-checks** the model file against the stored hash
- If the hash doesn't match, the model is **rejected** and an alert is generated

For **cloud models** (OpenAI, Anthropic, Bedrock), the app never touches the model binary, so integrity is handled by the provider.

### Model Registry Security

The model registry (declarative YAML) tracks:

| Field | Purpose |
|-------|---------|
| `name` | Internal model name (what apps reference) |
| `provider` | openai / anthropic / aws_bedrock / ollama |
| `model_id` | Provider's model ID (e.g., `gpt-4o`, `claude-sonnet-4-20250514`) |
| `hash_sha256` | For local models, SHA256 of the model file |
| `approved_by` | Security team member who approved |
| `approved_at` | Date of approval |
| `approved_for` | Environments this model is approved for |
| `rate_limit` | Max requests per minute per app |
| `block_cui_in_output` | Block CUI patterns in output (production only) |

Fine-tuned models are registered the same way, with an additional `base_model` field:

```yaml
spec:
  environments:
    production:
      models:
        - name: my-fine-tuned-gpt4
          provider: openai
          model_id: ft:gpt-4o:my-org:abc123
          base_model: gpt-4o
          approved_by: security-team
          approved_at: "2026-05-15"
          rate_limit: 200 req/min
```

---

## The Forge Platform CLI

**Forge** is the umbrella name for the entire platform. Everything is "Forge" — the CLI, the control plane, the shared services, the dev container, the pipeline, the SSP generator. Think of it like "AWS" — EC2, S3, and Lambda are services, but you say "I use AWS."

### What Forge Is

| Component | Description |
|-----------|-------------|
| **Forge CLI** (`forge`) | Command-line tool developers use: `forge init`, `forge deploy`, `forge promote` |
| **Forge Control Plane** | Kubernetes operator that manages namespaces, policies, pipelines |
| **Forge Shared Services** | Postgres, model-proxy, gateway-api, monitoring, scanning |
| **Forge Dev Container** | Pre-baked dev environment per namespace |
| **Forge VS Code Extension** | IDE integration |
| **Forge SSP Generator** | Auto-generates the System Security Plan |
| **Forge API** | REST endpoints for programmatic access (CLI, VS Code extension, other tools) |

### The Forge API Gateway Microservice

A thin REST service that sits in front of the ingress gateway and provides a **simple, programmatic API** for developers and AI tools:

```bash
# Deploy an app (CLI calls this under the hood)
POST /gateway/deploy
Body: { "app": "my-service", "image": "harbor.io/my-service:v1.2.3",
       "environment": "staging", "clearance": "public", "mfa_verified": true }
Response: { "deployment_id": "dep_abc123", "status": "pending",
            "url": "https://my-service.staging.forge.local" }

# Check deployment status
GET /gateway/status/dep_abc123
Response: { "status": "running", "healthy": true, "latency_p99": "45ms" }

# Request temporary prod access
POST /gateway/request-access
Body: { "namespace": "prod/my-service", "duration": "4h", "reason": "debugging" }
Response: { "request_id": "req_xyz789", "status": "pending", "approver": "security-admin" }

# Check your permissions
GET /gateway/permissions
Response: { "roles": ["developer"], "clearance": "public", "projects": ["project-x"],
            "can_deploy_to": ["dev", "staging"], "can_access": ["dev/*", "staging/*"] }

# Pre-check if an action is allowed (ABAC evaluation)
POST /gateway/abac-check
Body: { "action": "deploy", "resource": "prod/my-service",
        "attributes": { "clearance": "public", "mfa_verified": true } }
Response: { "allowed": false, "reason": "Insufficient clearance for production"

# List available models (from model proxy)
GET /gateway/models
Response: { "dev": ["local-llama3.1-8b", "gpt-4o", "claude-sonnet-4"],
            "production": ["gpt-4o", "claude-sonnet-4", "gpt-4o-mini"] }
```

**Why this microservice?** The AI developer's interaction is:

```
AI: "I need to deploy my service to staging"
→ AI calls: forge deploy --to staging
→ CLI calls: POST /gateway/deploy with SSO attributes baked in
→ Gateway API evaluates ABAC, runs admission control, deploys
→ CLI returns: "Deployed to staging → https://my-service.staging.forge.local"
```

The AI doesn't know about OPA policies, SSO claims, or gateway middleware. It just calls `forge deploy` and gets a result.

The microservice also provides a **`forge check`** pre-flight:

```bash
forge check --action deploy --target prod
→ Evaluates ABAC before attempting the deploy
→ Returns: "Blocked: clearance too low (public < confidential required)"
```

This is what makes the developer experience smooth — ask "can I deploy to prod?" before attempting, rather than failing mid-pipeline.

---

## Approved Technology Stack

### Languages

Only a curated subset. Platform maintains language runtimes as base images.

| Language | Versions | Frameworks |
|----------|----------|------------|
| Python | 3.11, 3.12 | FastAPI, Pydantic, SQLAlchemy, LangChain (approved), PyTorch (approved), numpy, pandas |
| Go | 1.21+ | Standard library, Gin, gRPC |
| TypeScript/Node | 20 LTS, 22 LTS | Express, Fastify, OpenAPI generator |

### Approved Libraries

A curated registry maintained by the platform team. Libraries must:

1. Have **no critical/high CVEs** in last 90 days
2. Have **SBOM generated** and stored
3. Have **license compliance** review passed (no GPL/copyleft without legal signoff)
4. Be **vetted for supply chain risk** (maintainer reputation, update frequency)
5. Be **FOSS or free to use and resell** (see Licensing Policy)

**Install flow:**
```
Developer requests: forge install langchain
  → Policy Engine checks approved registry
    → If approved: installs immediately
    → If NOT approved: creates ApprovalRequest
      → Security team reviews (CVE scan, license, maintainer risk)
      → Approves or denies
        → If approved: added to registry, installs, SSP updated
        → If denied: developer notified with reasoning
```

### Approved Base Images

All container images pull from platform Harbor registry.

```dockerfile
FROM forge/python:3.12-hardened
```

Base images are: minimal distroless or distroless-derived, patched within 24h of CVE disclosure, signed with Notary v2, SBOM attached at build time.

---

## Secret Store

Built-in, Vault-backed secret management with app-scoped access. For application-level data encryption, use **pgcrypto** (built into PostgreSQL, trusted extension).

```yaml
apiVersion: forge.sh/v1
kind: SecretRequest
metadata:
  name: my-app-secrets
  namespace: app-alpha
spec:
  secrets:
    - name: DB_CONNECTION_STRING
      type: vault-ref
      path: secret/data/platform/postgres/main
    - name: AI_API_KEY
      type: generated
      rotation: 90d
    - name: OAUTH_CLIENT_SECRET
      type: vault-ref
      path: secret/data/external/oauth/client
  access:
    - service: my-app-deployment
      permissions: read
```

**Features:**
- Secrets injected as volumes or env vars (configurable)
- Automatic rotation on schedule
- Audit trail: who accessed what, when
- No secrets in git, logs, or pod specs (sealed at rest)
- Cross-namespace secret sharing requires explicit policy approval
- **Application data encryption:** pgcrypto handles AES-256, HMAC, SHA-256, and random data generation inside PostgreSQL

### pgcrypto Capabilities

| Function | Use Case |
|----------|----------|
| `pgp_sym_encrypt()` / `pgp_sym_decrypt()` | Symmetric key encryption for sensitive columns |
| `pgp_pub_encrypt()` / `pgp_priv_decrypt()` | Asymmetric (public/private key) encryption |
| `hmac()` | HMAC for data integrity verification |
| `gen_random_bytes()` / `gen_random_uuid()` | Cryptographic random data |
| `digest()` | SHA-256, SHA-384, SHA-512 hashing |

---

## Git Integration & Pipeline

### Source Control

- Supports GitHub, GitLab, Azure DevOps via webhook integration
- Each app has a **canonical source repo** linked to its namespace
- Branch protection enforced by policy engine
- Code review required before merge (configurable)

### Pipeline Stages

```
┌─────────┐  ┌──────────┐  ┌───────────┐  ┌──────────┐  ┌──────────┐  ┌─────────┐
│  Commit  │→│  Build   │→│   Scan    │→│  Package │→│  Deploy  │→│  Monitor│
│          │  │          │  │           │  │          │  │          │  │         │
│ Lint     │  │ Approved │  │ Trivy     │  │ Sign     │  │ Validate │  │ Real-   │
│ Format   │  │ libs only│  │ Grype     │  │ Notary   │  │ Policy   │  │ time    │
│ Tests    │  │ Base img │  │ SBOM gen  │  │ Attach   │  │ Checks   │  │ tracing │
│ LLM eval │  │ from forge│  │ License   │  │ SBOM     │  │ Resource │  │ Anomaly │
│          │  │ registry │  │ scan      │  │          │  │ quotas   │  │ detect  │
└─────────┘  └──────────┘  └───────────┘  └──────────┘  └──────────┘  └─────────┘
```

### Pipeline Details

| Stage | Tool | Gate |
|-------|------|------|
| **Lint/Format** | ruff, golangci-lint, eslint | Must pass |
| **Tests** | pytest, go test, jest | Coverage floor: 80% |
| **LLM Evaluation** | Custom eval harness | Accuracy threshold per app |
| **Build** | BuildKit from approved base | No unapproved FROM |
| **Scan** | Trivy (image + deps), Grype (SBOM) | No critical/high CVEs |
| **SBOM** | Syft → CycloneDX JSON | Attached to image |
| **License** | FOSSA or similar | No forbidden licenses |
| **Sign** | Notary v2 / cosign | Image must be signed |
| **Policy** | OPA Gatekeeper admission | All constraints pass |
| **Deploy** | Kustomize/Helm from forge template | Resource quotas enforced |
| **Validate** | Health checks, smoke tests | Must pass before ungraded |
| **Monitor** | Prometheus, OpenTelemetry, Grafana | Continuous |

### Pipeline Artifacts (RMF Evidence)

Every pipeline run produces: SBOM (CycloneDX), vulnerability scan report, license compliance report, signed image reference, pipeline run log, deployment manifest.

---

## RMF / Compliance Integration

### How It Works

| RMF Step | Platform Mechanism |
|----------|-------------------|
| Categorize | App template includes impact level (FIPS 199) |
| Select Controls | OPA policies map to NIST 800-53 controls |
| Implement | Hardened base images, network policies, secrets |
| Assess | Automated continuous control monitoring (CCM) |
| Authorize | SSP auto-generated from pipeline artifacts |
| Monitor | Real-time compliance dashboard + drift detection |

### SSP Auto-Generation

```bash
forge ssp generate --app my-app --impact moderate
# Outputs: SSP draft, POAM template, ATO package
```

### Control Mapping (Examples)

| NIST 800-53 | Forge Control |
|-------------|---------------|
| AC-2 (Account Mgmt) | Service account RBAC per namespace |
| AC-3 (Access Enforcement) | OPA Gatekeeper + network policies |
| AC-6 (Least Privilege) | Restricted PSS, resource quotas |
| AU-2 (Audit Events) | pgaudit + OPA audit logs |
| CM-2 (Baseline Config) | Approved base images only |
| CM-6 (Config Settings) | OPA enforcement of secure defaults |
| CM-8 (SSP) | Auto-generated from platform data |
| RA-5 (Vulnerability Mgmt) | Trivy/Grype scan gate, 24h patch SLA |
| SC-7 (Boundary Protection) | Network policies, service mesh mTLS |
| SC-12 (Cryptography) | TLS 1.3 enforced, Vault/pgcrypto |
| SC-28 (Data at Rest) | Encrypted volumes, pgcrypto for columns |
| SI-2 (Flaw Remediation) | Pipeline blocks known CVEs |
| SI-4 (Monitor & Detect) | Prometheus, anomaly detection |

---

## Developer Workflow

### CLI Commands

```bash
# Bootstrap a new app
forge init my-ai-app --lang python --framework fastapi --impact moderate

# Add an approved dependency
forge install langchain  # works immediately

# Request an unapproved library
forge install custom-llm-lib  # → ApprovalRequest created

# Manage secrets
forge secrets mount DB_CONNECTION_STRING --vault-path secret/data/db/main
forge secrets generate AI_API_KEY --rotation 90d

# Encrypt a column at the DB level using pgcrypto
forge db encrypt-column users.ssn --algorithm pgp_sym

# Build and deploy
forge build
forge deploy --env dev

# Promote to staging
forge promote --to staging

# Promote to production
forge promote --to production

# View compliance status
forge compliance status --app my-ai-app
forge ssp generate --impact moderate

# View monitoring
forge logs --app my-ai-app --tail 100
forge metrics --app my-ai-app

# Open dev shell
forge shell --app my-ai-app --env dev
```

### VS Code Extension

- Integrate `forge init` into "New Project" flow
- Hover over `forge install` to see approval status
- Inline violation warnings in k8s manifests
- One-click SSP preview and compliance dashboard
- PostgreSQL schema browser with extension status

### App Template Structure

```
my-ai-app/
├── forge.yaml              # App manifest (language, impact, dependencies)
├── src/                    # Application source code
│   ├── main.py             # Entry point
│   └── ...
├── tests/
├── manifests/              # Auto-generated by forge
│   ├── deployment.yaml
│   ├── network-policy.yaml
│   └── secrets.yaml
├── Dockerfile              # FROM forge/python:3.12-hardened
└── .forge/
    └── approval-requests/  # Pending requests
```

---

## Microservice Technology

### Inter-Service Communication

- All communication through the **service mesh** (mTLS enforced)
- **API contracts** defined in OpenAPI/Protobuf, stored in shared registry
- **Service discovery** via Kubernetes DNS + mesh routing
- **Rate limiting** and **circuit breaking** at mesh level
- **Message queues** via pgmq (distributed, SQS-like)
- **Pub/Sub** via PostgreSQL native NOTIFY/LISTEN (transaction-scoped, reliable)

### Service Boundaries

Each microservice:
- Runs in the **same namespace** as its owning app
- Has its **own pod spec, resources, and secrets**
- Exposes only declared API endpoints
- Cannot access another service's secrets or databases directly
- Shares the **same PostgreSQL cluster** (different databases/schemas)

---

## Multi-Cluster / Multi-Tenant

### Platform Clusters

- **Dev clusters:** Faster policy checks, relaxed scan thresholds
- **Staging clusters:** Full scans, pre-ATO validation
- **Production clusters:** Full RMF controls, continuous monitoring

### Tenant Isolation

For organizations with multiple ATOs or customer environments:
- **Cluster-level or namespace-level tenant boundaries**
- **Separate shared-services instances** per tenant (optional)
- **Cross-tenant deployments blocked by policy**
- **Separate compliance packages** per tenant

---

## What This Is NOT

- ❌ Not a general-purpose PaaS. It's purpose-built for AI apps in regulated environments.
- ❌ Not a security tool bolted onto existing workflows. Security is the platform.
- ❌ Not a "choose your own stack" platform. The stack is curated and approved.
- ❌ Not a replacement for a security team. It makes them 10x more effective.

## What This IS

- ✅ An **accelerator** for ATO-bound AI development
- ✅ A **single source of truth** for what's running, what it depends on, and whether it's compliant
- ✅ A **developer experience** that makes security invisible
- ✅ A **compliance engine** that generates evidence automatically
- ✅ A **closed supply chain** where every component is vetted
- ✅ A **Postgres-first stack** that eliminates 5+ separate data services
- ✅ An **internal model proxy** — like Bedrock, but everything runs in-cluster, no credentials needed
- ✅ **Pre-baked dev environments** — every namespace ships with a full dev container

---

## MVP Scope (Phase 1)

1. **Kubernetes operator** managing namespace lifecycle
2. **Policy engine** with OPA Gatekeeper + approved library registry
3. **Secret store** integration with Vault/Sealed Secrets
4. **PostgreSQL shared instance** with pgvector, pgmq, pg_cron, pg_net, pgaudit, pgcrypto, pg_stat_statements, pg_partman, pg_trgm, and all trusted extensions pre-installed
5. **Model Proxy microservice** — single endpoint for all AI model access, model registry, rate limiting, credential management, guardrails, cost tracking
6. **Pipeline** with build → scan → sign → deploy stages
7. **Forge CLI** (`init`, `install`, `build`, `deploy`, `promote`, `secrets`, `db`, `shell`, `compliance`, `ssp`)
8. **Dev container image** — pre-baked with full toolchain, auto-configured
9. **Three environment templates** — dev (lightweight), staging (HA), production (full hardening)
10. **Forge shared services** — Prometheus, Grafana, Trivy, Grype, Harbor, Ingress, Service Mesh
11. **SSP auto-generator** (draft-level, needs human review)
12. **VS Code extension** (basic: init, install, compliance status)

## Phase 2

- LLM evaluation harness (model accuracy gates in pipeline)
- Continuous control monitoring dashboard
- Multi-cluster support (dev/staging/prod)
- Custom approval workflow engine
- Audit log viewer and export
- pgmq multi-tenant queue management
- PostgreSQL schema migration tooling
- Model evaluation & A/B testing in staging

## Phase 3

- Automated POAM tracking
- Red team / penetration test scheduling
- "Compliance as code" — version-controlled control implementations
- Marketplace for approved AI models (fine-tuned, evaluated, approved)
- PostgreSQL read replicas + connection pooling (PgBouncer) for scale
- Chaos engineering (Postgres replica failover, model proxy timeout testing)
- Federated identity deep integration (CAC/PIV, smart card auth flow)

---

## Non-Functional Requirements

| Requirement | Target |
|-------------|--------|
| Pipeline time (build + scan + deploy) | < 10 minutes |
| CVE patch SLA (base images) | 24 hours from disclosure |
| Secret rotation automation | Configurable per secret |
| Policy evaluation time | < 100ms per admission |
| Monitoring data retention | 90 days minimum |
| Audit log retention | 7 years (regulatory) |
| Uptime (shared services) | 99.9% |
| Namespace provisioning time | < 30 seconds |
| PostgreSQL connection pool (PgBouncer) | 1000+ concurrent connections |
| pgvector index build time (HNSW, 1M vectors) | < 5 minutes |
| pgmq message latency (enqueue to dequeue) | < 50ms |
| Model proxy P99 latency | < 500ms (internal) + external provider latency |
| Model proxy availability | 99.9% |
| Dev container startup time | < 10 seconds |
| Forge CLI command response time | < 2 seconds |

---

## Open Questions

1. **Which K8s distribution?** (EKS, GKE, AKS, or on-prem with k3s/RKE?) — Still deciding.
2. **Vault vs Sealed Secrets as primary?** Vault is more capable (secrets-as-a-service, transit engine, dynamic secrets). Sealed Secrets is simpler (GitOps-friendly). For FedRAMP, Vault's audit trail may be worth the complexity.
3. **Service mesh choice?** Istio — full-featured but complex. Linkerd — lightweight, low overhead. For regulated environments where every byte is auditable, Linkerd's simplicity may win.
4. **How deep does LLM eval go?** Simple accuracy tests vs full eval harness with guardrail testing, jailbreak resistance, and output validation.
5. **Multi-tenant at cluster or namespace level?** Depends on regulatory requirements.
6. **Who manages the approved library registry?** Platform team? Security team? Both?
7. **ATO scope:** FISMA Moderate baseline, High baseline, or both configurable?
8. **Which SSO provider?** (Keycloak, Okta, Azure AD, etc.) — Determines OIDC/SAML integration details.
9. **Model proxy technology:** Go (performance, small footprint) or Python (easier integration with AI tooling)?
10. **GPU scheduling for Ollama:** How to schedule local models on GPU nodes in the dev cluster? kube-scheduler-extender or Volcano?
11. **Observability depth:** Should we include Jaeger/Tempo for distributed tracing, or is Prometheus + OpenTelemetry collector sufficient for Phase 1?

### Resolved (Decision Made)

| Question | Decision |
|----------|----------|
| Postgres caching | Use shared_buffers for most workloads; UNLOGGED tables only for volatile cache data |
| pgmq vs NOTIFY | pgmq for durable distributed queues (SQS-like); NOTIFY for lightweight intra-app signaling |
| Connection pooling | PgBouncer in transaction mode |
| Backup strategy | pgBackRest (full, incremental, streaming WAL) |
| HA for Postgres | Patroni-managed cluster (3 nodes minimum) |
| Identity management | Consume SSO via OIDC/SAML; RBAC + ABAC via OPA; no user database needed |
| Data classification | Declarative labels in forge.yaml; two-layer encryption (pgcrypto + Vault transit) |
| Egress filtering | Default-deny; model-proxy is only external LLM egress; all other egress requires platform policy |
| Ingress auth | OIDC at gateway; apps trust gateway headers |
| Model security | Output scanning + prompt injection detection + hash-checking local models |
| JIT access | Time-limited, security-admin approved, fully audited |
| Dev container | Pre-baked with full toolchain, auto-configured, shared filesystem |
| Model proxy | Single endpoint, credential management, rate limiting, request logging, guardrails, cost tracking |
| ABAC | OPA Rego policies at admission + gateway middleware at ingress |
| API gateway microservice | Thin REST service for CLI/VS Code extension; provides deploy, check, permissions, ABAC-check endpoints |
| SSO attribute mapping | SSO groups → platform roles; SSO attributes → ABAC gates; no user DB needed |
| Encryption key lifecycle | pgcrypto handles app-level encryption; Vault transit engine handles key-at-rest encryption |
| Data retention | Declarative in forge.yaml; pg_cron purge jobs; right-to-be-forgotten with audit trail |
| DNS security | CoreDNS policies at cluster level; approved domain allowlist |
| Model integrity | SHA256 hash-check on model load for local Ollama models |
| Fine-tuned models | Registered same as base models with base_model field |
| Resource tagging | project attribute from SSO used for tagging and cost allocation |
| Session timeout | 15 min idle (prod), 30 min idle (dev/staging) |
| User provisioning | Automatic from SSO; default viewer role; elevations via JIT or group membership |
| API versioning | Path-based (`/v1/`, `/v2/`) managed by gateway |
| CORS | Configurable per app, default-deny |
| Model output validation | Proxy scans for PII patterns; logs flagged output; app decides action |
| Prompt injection defense | Proxy layer (auto-detect) + app layer (developer-controlled) |
| Data exfiltration prevention | Proxy scans input/output for sensitive patterns; configurable per-app policy |
| Forge name | Umbrella name for entire platform: CLI, control plane, shared services, dev container, pipeline, SSP generator |
| Gateway API microservice | Thin REST service; CLI/VS Code extension use it; provides deploy, check, permissions, ABAC-check |
| SSO provider | Not Keycloak — consume whatever SSO provider organization already has |
| Phase 1 scope | OIDC/SAML integration, ABAC, data classification, networking, model security included |
| Phase 3 items moved up | Federated identity, CAC/PIV deep integration now in Phase 1+2 scope |
| Chaos engineering | Phase 2 — test Postgres failover, model proxy timeout, network partition recovery |
| Model registry | Declarative YAML; environment-specific; tracks hash, rate limits, CUI blocking |

## Current spec

SecureAI Forge is a regulated-environment AI development platform (K8s-native, Postgres-centric, model-proxy architecture). The monorepo is scaffolded with @forge/shared types built and a Go operator with 6 CRD skeletons. Another session is working Phase 1. User wants a full 4-phase goal plan covering all components (CLI, model-proxy, gateway-api, operator, Helm charts, policies, environments, SSP generator, VS Code extension) for review before execution begins. K8s is distribution-agnostic with Docker DINk for dev/testing.

## Q&A history

No answers yet.
