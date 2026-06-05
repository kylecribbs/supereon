# SecureAI Forge — Air-Gapped Installation Guide

## Overview

SecureAI Forge can be deployed in fully disconnected (air-gapped) environments. The only prerequisite is a running Kubernetes cluster (1.28+). All container images, Helm charts, and database schemas are bundled in a single offline archive.

## Prerequisites

| Requirement | Version | Notes |
|-------------|---------|-------|
| Kubernetes   | 1.28+   | Any distribution (EKS, AKS, GKE, k3s, RKE2, etc.) |
| kubectl      | Any     | Configured to access your cluster |
| helm         | v3+     | For chart installation |
| docker       | 20+     | For loading container images (on the install machine) |
| Disk space   | 5 GB+   | For the bundle and loaded images |

## Quick Start

```bash
# 1. Transfer the bundle to your air-gapped environment
scp forge-v0.1.0-amd64.tar.gz user@airgap-host:~/

# 2. Extract the bundle
tar -xzf forge-v0.1.0-amd64.tar.gz

# 3. Run the installer (interactive wizard on first run)
./forge-v0.1.0/bin/forge install ./forge-v0.1.0

# 4. Access Forge UI
# Follow the output URL (default: https://forge.local)
```

## Commands

### `forge install <bundle>`

Install the platform from an offline bundle.

```bash
forge install ./forge-v0.1.0

# With options
forge install ./forge-v0.1.0 \
  --config ./forge-config.yaml \    # Skip wizard, use existing config
  --namespace my-forge \             # Custom namespace
  --skip monitoring,vault \          # Skip specific components
  --verbose                          # Detailed output
```

**Options:**
- `--config <path>` — Path to an existing `forge-config.yaml` (skips the wizard)
- `--skip <components>` — Comma-separated list of components to skip
- `--namespace <ns>` — Override the Kubernetes namespace
- `--context <ctx>` — Override the kubectl context
- `--reconfigure` — Re-run the interactive wizard even if config exists
- `--verbose` — Show detailed diagnostics on failure
- `--timeout <seconds>` — Timeout per Helm operation (default: 180)

**Skippable components:** `postgres`, `modelProxy`, `gatewayApi`, `forgeUi`, `workspaceAgent`, `monitoring`, `vault`, `registry`, `opaPolicies`

### `forge upgrade <bundle>`

Upgrade to a new version from a new offline bundle.

```bash
forge upgrade ./forge-v0.2.0

# With options
forge upgrade ./forge-v0.2.0 \
  --skip monitoring \               # Skip monitoring chart upgrade
  --verbose                          # Detailed diagnostics
```

Upgrades are best-effort. Most upgrades are container image swaps. Database schema is converged idempotently.

### `forge package`

Build an offline bundle from source (for CI or custom builds).

```bash
forge package

# With options
forge package \
  --version 0.2.0 \
  --arch amd64 \
  --output ./dist \
  --include-bin                      # Include the forge CLI binary
```

## Configuration

The interactive wizard creates `forge-config.yaml` on first run:

```yaml
apiVersion: forge.sh/v1alpha1
kind: PlatformConfig

cluster:
  context: my-k8s-cluster
  namespace: forge-platform

ingress:
  type: nginx          # nginx | byo | none
  host: forge.local

tls:
  mode: self-signed    # self-signed | byo | none
  cert: ""             # Path to cert (BYO mode)
  key: ""              # Path to key (BYO mode)

registry:
  mode: auto           # auto | deploy | existing
  url: ""              # Existing registry URL
  namespace: forge

postgres:
  mode: deploy         # deploy | existing
  host: ""
  port: 5432
  database: forge
  username: forge
  password: ""         # Auto-generated if empty

components:
  postgres: true
  modelProxy: true
  gatewayApi: true
  forgeUi: true
  workspaceAgent: true
  monitoring: true
  vault: true
  registry: true
  opaPolicies: true
```

## AI Model Backends

SecureAI Forge does **not** bundle AI models. The `model-proxy` service connects to deployer-provided backends. Configure your preferred backend after installation through the Forge UI (Settings → AI Providers).

### Supported Backends

#### Ollama (Recommended for Air-Gapped)

Run Ollama alongside Forge in your cluster for fully offline AI inference.

```bash
# Deploy Ollama (add to your cluster before or after Forge)
helm install ollama ollama/ollama --namespace ai --set ollama.models.pull=llama3

# Then in Forge UI: Settings → AI Providers → Add
#   Type: ollama
#   URL: http://ollama.ai.svc.cluster.local:11434
```

**Recommended models:**
| Model | Size | Use Case |
|-------|------|----------|
| `llama3:8b` | 4.7 GB | General purpose, good balance of speed and quality |
| `llama3:70b` | 40 GB | High-quality code generation and analysis |
| `codellama:34b` | 20 GB | Specialized for code generation |
| `mistral:7b` | 4.1 GB | Fast responses, good for chat |
| `deepseek-coder:33b` | 19 GB | Excellent code generation |
| `qwen2.5-coder:32b` | 19 GB | Strong code understanding |

**Minimum GPU:** NVIDIA T4 (16 GB VRAM) for 8B models, A100 (80 GB VRAM) for 70B models.

#### Amazon Bedrock

For environments with AWS connectivity (but no direct internet for model downloads).

```yaml
# In Forge UI: Settings → AI Providers → Add
#   Type: bedrock
#   Region: us-east-1
#   Access Key: AKIA...
#   Secret Key: ...
```

**Recommended models:**
- `anthropic.claude-sonnet-4-20250514` — Best overall quality
- `anthropic.claude-haiku-3-20240307` — Fast, cost-effective
- `amazon.nova-pro-v1:0` — Good balance

#### OpenAI-Compatible APIs

Any OpenAI-compatible endpoint (Azure OpenAI, vLLM, LocalAI, etc.).

```yaml
# In Forge UI: Settings → AI Providers → Add
#   Type: openai-compatible
#   URL: https://your-api.example.com/v1
#   API Key: sk-...
#   Model: gpt-4o
```

### Agent-Model Mapping

Forge uses specialized AI agents. Map each agent to an appropriate model:

| Agent | Recommended Model | Why |
|-------|-------------------|-----|
| Orchestrator | `gpt-4o` or `llama3:70b` | Needs strong reasoning for task decomposition |
| Planner | `gpt-4o` or `llama3:70b` | Needs strategic thinking |
| Developer | `deepseek-coder:33b` or `gpt-4o` | Specialized code generation |
| Reviewer | `claude-sonnet-4` or `qwen2.5-coder:32b` | Careful analysis, security focus |

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                  Kubernetes Cluster                  │
│                                                      │
│  ┌──────────┐  ┌───────────┐  ┌──────────────────┐  │
│  │ Forge UI  │  │ Gateway   │  │ Model Proxy      │  │
│  │ (Web UI)  │  │ API       │  │ (AI backend)     │  │
│  └─────┬────┘  └─────┬─────┘  └────────┬─────────┘  │
│        │              │                  │            │
│        └──────┬───────┘                  │            │
│               │                          │            │
│        ┌──────┴──────┐          ┌────────┴────────┐  │
│        │ PostgreSQL  │          │ Ollama / Bedrock │  │
│        │ (pgvector,  │          │ (your AI backend)│  │
│        │  pgmq, ...) │          └─────────────────┘  │
│        └─────────────┘                                  │
│                                                      │
│  ┌──────────┐  ┌───────────┐  ┌──────────────────┐  │
│  │ Vault     │  │ Monitoring │  │ Registry         │  │
│  │ (Secrets) │  │ (Prom/Graf)│  │ (Harbor/Docker)  │  │
│  └───────────┘  └───────────┘  └──────────────────┘  │
│                                                      │
│  ┌──────────────────────────────────────────────────┐ │
│  │ nginx-ingress + cert-manager (self-signed TLS)   │ │
│  └──────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────┘
```

## Upgrade Process

1. Transfer the new bundle to the air-gapped environment
2. Run `forge upgrade ./forge-vX.Y.Z`
3. The installer:
   - Loads new container images
   - Upgrades Helm charts (image swaps)
   - Re-converges database schema (idempotent DDL)
   - Updates `forge-config.yaml` with new version

```bash
# Example upgrade
forge upgrade ./forge-v0.2.0 --verbose
```

On failure, run with `--verbose` for a detailed diagnostic report including pod logs, Helm release status, and cluster events.

## Troubleshooting

```bash
# Check all pod status
kubectl get pods -n forge-platform

# View installer diagnostics
forge install ./forge-v0.1.0 --verbose

# Check a specific component
kubectl logs -n forge-platform -l app.kubernetes.io/name=forge-ui
helm status forge-ui -n forge-platform

# Re-run the configuration wizard
forge install ./forge-v0.1.0 --reconfigure

# Port-forward for local access
kubectl port-forward -n forge-platform svc/forge-ui 3000:3000
```

## Bundle Structure

```
forge-vX.Y.Z/
├── manifest.json         # Bundle metadata and checksums
├── images/               # Container image tarballs
│   ├── forge-ui.tar
│   ├── model-proxy.tar
│   ├── gateway-api.tar
│   ├── workspace-agent.tar
│   ├── postgres.tar
│   └── ...
├── charts/               # Packaged Helm charts
│   ├── postgres-0.1.0.tgz
│   ├── model-proxy-0.1.0.tgz
│   └── ...
├── migrations/           # Database convergence SQL
│   └── 001_init.sql
├── bin/                  # Forge CLI binary
│   └── forge
└── config/               # Default templates
```
