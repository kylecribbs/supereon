# SecureAI Forge — 1-Click Install Plan

## Overview

Make the entire SecureAI Forge platform deployable from a **single binary** (`forge`) on any Kubernetes cluster. The platform is exposed entirely through standard Kubernetes Ingress — users bring their own ingress controller and TLS certificates.

## Target Install Experience

```bash
# Download the single binary
curl -fsSL https://releases.forge.sh/forge-linux-amd64 -o forge
chmod +x forge

# Install — interactive wizard guides through configuration
./forge install

# Install — air-gapped / offline
./forge install --bundle forge-v0.1.0.tar.gz

# Install — non-interactive with config file
./forge install --config forge-config.yaml

# Package a release bundle (CI/CD)
./forge package --version 0.1.0 --arch amd64 --output ./dist/
```

**The `forge` CLI binary is the single installer.** It already has:
- Offline bundle loading, extraction, and checksum verification (`bundle.ts`)
- Docker image loading from tarballs (`image-loader.ts`)
- Container registry deployment or BYO (`registry.ts`)
- Helm chart installation (`helm-installer.ts`)
- Ingress controller setup (`ingress.ts`)
- Certificate manager setup (`cert-manager.ts`)
- Database convergence/migration (`db-converge.ts`)
- Interactive configuration wizard (`wizard.ts`)
- Diagnostic reporting (`diagnostics.ts`)
- Full type system for config, manifests, and options (`types.ts`)

**What the CLI is missing (the gaps):**
1. `forge install` command is not wired up to the installer services
2. `forge package` command is not wired up to create bundles
3. Helm charts are not consolidated into the bundle
4. ws-proxy is not in the forge-ui Helm chart
5. forge-operator is not a Helm chart
6. No `forge` CLI binary distribution (compiled via `pkg` or `nexe`)

## Architecture

```
forge CLI (single binary, ~50MB)
  │
  ├── forge install ──────────── Interactive or config-driven install
  │   ├── Load bundle (tar.gz or directory)
  │   ├── Run wizard (first time) or load forge-config.yaml
  │   ├── Load Docker images into registry
  │   ├── Install Helm charts via Helm SDK
  │   ├── Converge database schema
  │   └── Print access URL + credentials
  │
  ├── forge upgrade ──────────── Rolling upgrade from new bundle
  │
  ├── forge package ──────────── Create distributable bundle
  │   ├── Build Docker images
  │   ├── docker save → images/*.tar
  │   ├── Package Helm charts → charts/
  │   ├── Generate manifest.json with checksums
  │   └── tar.gz everything → forge-vX.Y.Z.tar.gz
  │
  └── forge uninstall ────────── Clean teardown
```

```
User's Ingress Controller (nginx, traefik, etc.)
  │
  │  TLS termination (user-managed: Let's Encrypt, custom certs, etc.)
  │
  ├── /ws/* ──────────────────► ws-proxy:8080 (WebSocket)
  ├── /api/workspaces/* ─────► ws-proxy:8080 (HTTP proxy + WebSocket)
  └── /* ────────────────────► forge-ui:3000  (web app)
                                    │
                                    ├── forge-ui (Next.js)
                                    ├── ws-proxy (WebSocket proxy)
                                    └── workspace agents (per-workspace pods)
                                          │
                          shared-services ─┤
                                          ├── postgres:5432
                                          ├── model-proxy:8080
                                          └── gateway-api:8080
                          forge-operator-system
                                          └── forge-operator (manages workspace CRs)
```

## Distributable Bundle Format

```
forge-v0.1.0.tar.gz
├── forge-v0.1.0/
│   ├── manifest.json              # Version, checksums, image list
│   ├── bin/
│   │   └── forge                  # CLI binary (linux-amd64 or linux-arm64)
│   ├── images/
│   │   ├── forge-ui.tar           # docker save forge/forge-ui:0.1.0
│   │   ├── ws-proxy.tar           # docker save forge/ws-proxy:0.1.0
│   │   ├── workspace-agent.tar    # docker save forge/workspace-agent:0.1.0
│   │   ├── model-proxy.tar        # docker save forge/model-proxy:0.1.0
│   │   ├── gateway-api.tar        # docker save forge/gateway-api:0.1.0
│   │   └── forge-operator.tar     # docker save secureai-forge/operator:0.1.0
│   ├── charts/
│   │   ├── forge-platform/        # Umbrella chart (with all subcharts)
│   │   ├── postgres/
│   │   ├── forge-ui/              # Includes ws-proxy templates
│   │   ├── forge-operator/
│   │   ├── model-proxy/
│   │   ├── gateway-api/
│   │   └── workspace-agent/
│   ├── migrations/
│   │   └── (SQL files, if needed outside app startup)
│   └── config/
│       ├── forge-config.example.yaml
│       └── ingress-examples/
│           ├── nginx.yaml
│           └── traefik.yaml
```

## Component Inventory

### Existing CLI installer services (in `packages/cli/src/services/installer/`)

| Service | File | Status |
|---------|------|--------|
| Bundle loading | `bundle.ts` | ✅ Complete — tar.gz extraction, checksums, manifest validation |
| Image loading | `image-loader.ts` | ✅ Complete — docker load + push to registry |
| Registry | `registry.ts` | ✅ Complete — deploy or use existing |
| Helm install | `helm-installer.ts` | ✅ Complete — chart installation via Helm binary |
| Ingress | `ingress.ts` | ✅ Complete — detect/deploy nginx-ingress |
| Cert-manager | `cert-manager.ts` | ✅ Complete — detect/deploy cert-manager |
| DB converge | `db-converge.ts` | ✅ Complete — schema migration |
| Wizard | `wizard.ts` | ✅ Complete — interactive config |
| Diagnostics | `diagnostics.ts` | ✅ Complete — step reporting |
| Types | `types.ts` | ✅ Complete — full type system |

### Gaps — CLI commands not wired up

| Gap | What's Needed |
|-----|---------------|
| `forge install` command | Wire `commands/install.ts` → installer services |
| `forge upgrade` command | Wire `commands/upgrade.ts` → installer services |
| `forge package` command | Wire `commands/package.ts` → create distributable bundles |
| `forge uninstall` command | New command — `helm uninstall` + cleanup |
| CLI binary compilation | Use `pkg` or `nexe` to compile Node.js CLI to standalone binary |

### Gaps — Helm charts

| Component | Current State | What Needs to Change |
|-----------|--------------|---------------------|
| `forge-ui` | Helm chart in `charts/forge-ui/` | Add ws-proxy deployment+service as sub-template |
| `ws-proxy` | Raw manifest `packages/ws-proxy/k8s-manifest.yaml` | Move into `charts/forge-ui/templates/` as optional component |
| `forge-operator` | Kustomize in `operator/config/` | Create Helm chart wrapper |
| `forge-platform` | Umbrella chart `charts/forge-platform/` | Add forge-operator subchart, fix dependencies |

### Gaps — Dev scripts

| Item | Current State | Action |
|------|--------------|--------|
| `forge-proxy` (host nginx on :8443) | Docker container, not in repo | **DELETE** — platform uses K8s Ingress only |
| `deploy-all.sh` | Working but incomplete | Keep as dev-mode script, rewrite to use umbrella chart |

### Things to DELETE

| Item | Reason |
|------|--------|
| `forge-proxy` Docker container (running on host) | Replaced by K8s Ingress |
| `packages/ws-proxy/k8s-manifest.yaml` | Replaced by Helm chart templates |

---

## Implementation Plan

### Step 1: Move ws-proxy into forge-ui Helm chart

**Files to create:**
- `charts/forge-ui/templates/ws-proxy-deployment.yaml`
- `charts/forge-ui/templates/ws-proxy-service.yaml`

**Files to modify:**
- `charts/forge-ui/values.yaml` — add `wsProxy` section
- `charts/forge-ui/templates/ingress.yaml` — already references ws-proxy service

**Files to delete:**
- `packages/ws-proxy/k8s-manifest.yaml`

**Values to add to `charts/forge-ui/values.yaml`:**

```yaml
wsProxy:
  enabled: true
  image:
    repository: forge/ws-proxy
    tag: latest
    pullPolicy: IfNotPresent
  env:
    port: "8080"
    # JWT_SECRET — shared with forge-ui, reads from same secret
    # DATABASE_URL — constructed from postgres credentials
```

The ws-proxy deployment reads:
- `JWT_SECRET` from `forge-ui-jwt` secret (same as forge-ui)
- `DATABASE_URL` from a new `ws-proxy-db` secret or constructed in the template

### Step 2: Create forge-operator Helm chart

**Directory to create:**
- `charts/forge-operator/`
  - `Chart.yaml`
  - `values.yaml`
  - `templates/` — generated from existing Kustomize manifests in `operator/config/`

**Approach:** Use `helmify` or manually convert the Kustomize manifests. The chart installs:
- CRDs (`Workspace` custom resource)
- Operator deployment + service account
- RBAC

### Step 3: Update forge-platform umbrella chart

**Modify `charts/forge-platform/Chart.yaml`:**
- Add `forge-operator` as a subchart dependency
- Ensure all subcharts are listed

**Modify `charts/forge-platform/values.yaml`:**
- Add `forge-operator` section
- Add `wsProxy` section under `forge-ui`
- Add sensible defaults for all components

**Run `helm dependency update`** to update `Chart.lock`.

### Step 4: Wire up CLI `forge install` command

**File to create/modify:**
- `packages/cli/src/commands/install.ts` — wire to existing installer services

**Flow:**
```
forge install [--bundle path] [--config path] [--skip components...]
  │
  ├── 1. Load config (wizard or --config file)
  ├── 2. Load bundle (extract tar.gz if needed)
  ├── 3. Verify checksums
  ├── 4. Ensure registry (deploy or use existing)
  ├── 5. Load images into registry
  ├── 6. Ensure ingress controller
  ├── 7. Ensure cert-manager (if TLS mode = byo or self-signed)
  ├── 8. Install Helm charts (forge-platform umbrella)
  ├── 9. Converge database
  ├── 10. Wait for health checks
  └── 11. Print credentials + ingress instructions
```

### Step 5: Wire up CLI `forge package` command

**File to create/modify:**
- `packages/cli/src/commands/package.ts` — create distributable bundle

**Flow:**
```
forge package --version 0.1.0 --arch amd64
  │
  ├── 1. Build all Docker images
  ├── 2. docker save each image → images/*.tar
  ├── 3. Package Helm charts → charts/
  ├── 4. Generate manifest.json with SHA-256 checksums
  ├── 5. Compile forge CLI binary for target arch
  ├── 6. Include bin/, config/, migrations/
  └── 7. tar.gz everything → forge-v0.1.0-linux-amd64.tar.gz
```

### Step 6: Wire up CLI `forge upgrade` command

**File to create/modify:**
- `packages/cli/src/commands/upgrade.ts` — rolling upgrade from new bundle

**Flow:**
```
forge upgrade --bundle forge-v0.2.0.tar.gz
  │
  ├── 1. Load existing forge-config.yaml
  ├── 2. Load new bundle
  ├── 3. Load new images into registry
  ├── 4. helm upgrade forge-platform with new charts
  ├── 5. Converge database (new migrations)
  └── 6. Wait for health checks
```

### Step 7: Wire up CLI `forge uninstall` command

**File to create:**
- `packages/cli/src/commands/uninstall.ts`

**Flow:**
```
forge uninstall
  │
  ├── 1. Confirm with user
  ├── 2. helm uninstall forge-platform
  ├── 3. Optionally delete PVCs (--delete-data)
  ├── 4. Optionally delete namespaces
  └── 5. Optionally remove registry
```

### Step 8: Compile CLI to standalone binary

**Options:**
- **`pkg`** (by Vercel) — compiles Node.js to standalone binary. Simplest.
- **`nexe`** — similar approach, bundles Node.js + app.
- **`sea`** (Node.js Single Executable Application) — native Node.js 20+ feature.

**Recommended: `pkg`**
```bash
# Build for multiple platforms
npx pkg packages/cli --targets node20-linux-x64,node20-linux-arm64,node20-macos-x64 --output dist/forge
```

The compiled binary:
- Has no external dependencies (bundles Node.js runtime)
- Works on any Linux/macOS without Node.js installed
- Size: ~50-70MB

### Step 9: Rewrite deploy-all.sh (dev-mode)

Keep `deploy-all.sh` as a **developer convenience** for repo-local development:

```bash
#!/usr/bin/env bash
# Dev-mode deploy — builds images + installs umbrella chart
# Production installs should use: forge install --bundle forge-v0.1.0.tar.gz

# 1. Check prerequisites
# 2. Build Docker images (all 6)
# 3. helm install forge-platform ./charts/forge-platform \
#      --set forge-ui.env.DATABASE_URL=... \
#      --set forge-ui.env.JWT_SECRET=<generated> \
#      --wait
# 4. Print summary
```

### Step 10: Delete forge-proxy

- Stop and remove the `forge-proxy` Docker container
- Remove any references to port 8443 from docs/scripts
- The platform now exposes via K8s Ingress only

### Step 11: Create CI/CD pipeline for releases

**GitHub Actions workflow (`.github/workflows/release.yml`):**
```yaml
on:
  push:
    tags: ['v*']
jobs:
  release:
    steps:
      - uses: actions/checkout@v4
      - name: Build Docker images
      - name: Compile forge CLI binary (linux-amd64, linux-arm64, macos)
      - name: Package bundle (forge package)
      - name: Upload to GitHub Releases
        artifacts:
          - forge-vX.Y.Z-linux-amd64.tar.gz
          - forge-vX.Y.Z-linux-arm64.tar.gz
          - forge-vX.Y.Z-darwin-amd64.tar.gz
          - forge (macos binary, for local dev)
```

---

## Ingress Requirements (What Users Must Configure)

The platform exposes a single `Ingress` resource (or users can create their own). Required routing:

| Path | Backend | Protocol | Notes |
|------|---------|----------|-------|
| `/ws` (prefix) | `ws-proxy:8080` | HTTP + WebSocket | Terminal and IDE WebSocket connections |
| `/api/workspaces` (prefix) | `ws-proxy:8080` | HTTP + WebSocket | REST API proxy + IDE WebSocket upgrades |
| `/` (prefix) | `forge-ui:3000` | HTTP | Web application |

**Required ingress annotations (nginx):**
```yaml
nginx.ingress.kubernetes.io/proxy-read-timeout: "3600"
nginx.ingress.kubernetes.io/proxy-send-timeout: "3600"
nginx.ingress.kubernetes.io/proxy-connect-timeout: "3600"
nginx.ingress.kubernetes.io/proxy-buffering: "off"
nginx.ingress.kubernetes.io/websocket-services: "ws-proxy"
```

**For other ingress controllers:** WebSocket support must be enabled with equivalent settings.

---

## Security Considerations

1. **Secrets generation** — install.sh generates cryptographically secure random secrets
2. **No hardcoded credentials** — all passwords/secrets are generated or user-provided
3. **ws-proxy DATABASE_URL** — currently hardcoded in manifest; move to K8s secret
4. **Admin password** — generated, printed once, stored in K8s secret
5. **JWT_SECRET** — shared between forge-ui and ws-proxy via same K8s secret

---

## File Tree (After Implementation)

```
SecureAI/
├── packages/
│   ├── cli/                            # forge CLI (THE single binary installer)
│   │   ├── src/
│   │   │   ├── commands/
│   │   │   │   ├── install.ts          # MODIFIED — wire to installer services
│   │   │   │   ├── upgrade.ts          # MODIFIED — wire to installer services
│   │   │   │   ├── package.ts          # MODIFIED — create distributable bundles
│   │   │   │   └── uninstall.ts        # NEW — clean teardown
│   │   │   └── services/
│   │   │       └── installer/          # Already exists, fully implemented
│   │   │           ├── bundle.ts
│   │   │           ├── image-loader.ts
│   │   │           ├── registry.ts
│   │   │           ├── helm-installer.ts
│   │   │           ├── ingress.ts
│   │   │           ├── cert-manager.ts
│   │   │           ├── db-converge.ts
│   │   │           ├── wizard.ts
│   │   │           ├── diagnostics.ts
│   │   │           └── types.ts
│   │   ├── Dockerfile
│   │   └── package.json
│   ├── forge-ui/                       # Next.js app
│   ├── ws-proxy/                       # WebSocket proxy (image built, K8s config in chart)
│   │   ├── Dockerfile
│   │   ├── src/
│   │   └── (delete k8s-manifest.yaml)
│   ├── workspace-agent/                # Workspace agent
│   ├── model-proxy/                    # Model proxy
│   └── gateway-api/                    # Gateway API
├── charts/
│   ├── forge-platform/                 # Umbrella chart
│   │   ├── Chart.yaml                  # UPDATED — all subcharts listed
│   │   ├── values.yaml                 # UPDATED — all defaults
│   │   └── charts/                     # Subchart dependencies
│   ├── forge-ui/
│   │   └── templates/
│   │       ├── deployment.yaml         # forge-ui deployment
│   │       ├── ws-proxy-deployment.yaml # NEW — ws-proxy deployment
│   │       ├── ws-proxy-service.yaml    # NEW — ws-proxy service
│   │       ├── ingress.yaml            # UPDATED — all routes
│   │       ├── service.yaml
│   │       ├── secret.yaml
│   │       └── ...
│   ├── forge-operator/                 # NEW — Helm chart for operator
│   │   ├── Chart.yaml
│   │   ├── values.yaml
│   │   └── templates/
│   │       ├── crds.yaml
│   │       ├── deployment.yaml
│   │       └── rbac.yaml
│   ├── postgres/                       # Existing
│   ├── model-proxy/                    # Existing
│   ├── gateway-api/                    # Existing
│   └── workspace-agent/                # Existing (per-workspace template)
├── operator/                           # K8s operator (Go)
├── scripts/
│   ├── deploy-all.sh                   # REWRITTEN — dev-mode, uses umbrella chart
│   └── build-release.sh               # NEW — CI/CD: builds images + packages bundle
├── .github/
│   └── workflows/
│       └── release.yml                 # NEW — GitHub Actions release pipeline
├── PLAN.md                             # THIS FILE
└── docs/
    └── ingress-setup.md                # NEW — ingress configuration guide
```

## Execution Order

1. **Step 1** — ws-proxy into forge-ui chart (unblocks everything)
2. **Step 2** — forge-operator Helm chart
3. **Step 3** — Update forge-platform umbrella chart
4. **Step 4** — Wire up `forge install` command
5. **Step 5** — Wire up `forge package` command
6. **Step 6** — Wire up `forge upgrade` command
7. **Step 7** — Wire up `forge uninstall` command
8. **Step 8** — Compile CLI to standalone binary
9. **Step 9** — Rewrite deploy-all.sh (dev-mode)
10. **Step 10** — Delete forge-proxy
11. **Step 11** — CI/CD release pipeline
12. **Verify** — Clean cluster deploy test using `forge install --bundle`
