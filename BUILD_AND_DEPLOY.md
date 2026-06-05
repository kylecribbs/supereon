# SecureAI Forge — Build & Deployment Guide

## Architecture Overview

SecureAI Forge runs on Kubernetes. Every component is containerized, deployed via Helm charts, and managed by a Kubernetes Operator. The platform is designed for self-hosted, air-gapped, and government-regulated environments.

```
┌─────────────────────────────────────────────────────────────────────┐
│                        Kubernetes Cluster                           │
│                                                                     │
│  ┌─────────────┐  ┌──────────────┐  ┌───────────────────────────┐  │
│  │  ingress-    │  │   forge-ui   │  │     shared-services       │  │
│  │  nginx       │  │              │  │  ┌────────┐ ┌───────────┐ │  │
│  │             │──│  Next.js App  │  │  │postgres│ │model-proxy│ │  │
│  │  TLS term   │  │  Port 3000   │──│  │ :5432  │ │  :8080    │ │  │
│  │  Routing    │  │              │  │  └────────┘ └───────────┘ │  │
│  └─────────────┘  │  + ws-proxy  │  │  ┌─────────────────────┐ │  │
│                   │  Port 8080   │  │  │    gateway-api      │ │  │
│                   └──────────────┘  │  │      :8080           │ │  │
│                                     │  └─────────────────────┘ │  │
│  ┌─────────────────────────────┐    └───────────────────────────┘  │
│  │  forge-operator-system      │                                    │
│  │  Watches CRDs, creates      │    ┌───────────────────────────┐  │
│  │  workspace namespaces +     │    │   forge-kyle-test         │  │
│  │  pods per workspace         │    │  ┌─────────────────────┐  │  │
│  └─────────────────────────────┘    │  │  workspace-agent    │  │  │
│                                     │  │  :8090 (file ops)   │  │  │
│                                     │  │  :8080 (code-server)│  │  │
│                                     │  │  /workspace (PVC)   │  │  │
│                                     │  └─────────────────────┘  │  │
│                                     └───────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────┘
```

## Repository Structure

```
SecureAI/
├── packages/
│   ├── forge-ui/           # Next.js web app (main UI)
│   ├── workspace-agent/    # Agent running inside each workspace pod
│   ├── ws-proxy/           # WebSocket proxy (terminal, IDE bridge)
│   ├── model-proxy/        # AI model proxy (rate limiting, routing)
│   ├── gateway-api/        # API gateway (auth, RBAC, audit)
│   ├── shared/             # Shared types and utilities
│   ├── cli/                # CLI tool for platform management
│   ├── ssp-generator/      # System Security Plan generator
│   └── vscode-extension/   # VS Code extension for Forge
├── charts/
│   ├── forge-platform/     # Umbrella Helm chart
│   ├── forge-ui/           # forge-ui Helm chart
│   ├── workspace-agent/    # workspace-agent Helm chart
│   ├── postgres/           # PostgreSQL Helm chart
│   ├── model-proxy/        # model-proxy Helm chart
│   ├── gateway-api/        # gateway-api Helm chart
│   └── ...                 # Other component charts
└── db/
    └── migrations/         # SQL migration files
```

---

## Building Images

All Dockerfiles are multi-stage builds. Build from the **repository root**, not from the package directory. The monorepo uses pnpm workspaces — sibling packages like `@forge/shared` must be resolvable.

### forge-ui (Web Application)

```bash
docker build -t forge/forge-ui:v0.1.31-scrum -f packages/forge-ui/Dockerfile .
```

**What it does:**
1. `node:22-slim` base, installs pnpm
2. Copies workspace manifests + package.json files
3. `pnpm install --frozen-lockfile` — installs all deps
4. Copies full source (`packages/shared/` + `packages/forge-ui/`)
5. Builds `@forge/shared` first, then `@forge/forge-ui` (Next.js)
6. Production stage copies `.next/standalone` output + static assets
7. Runs as non-root user `nextjs` (uid 1001) on port 3000

**Key Next.js config** (`next.config.ts`):
```typescript
output: "standalone"          // Trims node_modules to only what's needed
serverExternalPackages: ["pg"] // pg uses native bindings, can't be bundled
```

### workspace-agent (Workspace Sidecar)

```bash
docker build -t forge/workspace-agent:latest -f packages/workspace-agent/Dockerfile .
```

**What it does:**
1. Builds TypeScript → `dist/`
2. Production image includes `node-pty` (native module, rebuilt from source)
3. Installs `code-server` (VS Code in browser)
4. Entrypoint starts both `code-server` (port 8080) and the workspace agent (port 8090)
5. Initializes `/workspace/` with a git repo + README on first run

### Other Images

```bash
docker build -t forge/ws-proxy:latest -f packages/ws-proxy/Dockerfile .
docker build -t forge/model-proxy:latest -f packages/model-proxy/Dockerfile .
docker build -t forge/gateway-api:latest -f packages/gateway-api/Dockerfile .
```

---

## Kubernetes Cluster Setup

### Cluster Creation (Local Dev)

Using Docker Desktop + kind:

```bash
kind create cluster --name desktop
```

### Infrastructure Components

```bash
# Install nginx ingress controller
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/kind.yaml

# Install local-path storage provisioner (already in kind)
# Install metrics-server
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
```

### PostgreSQL

```bash
helm install postgres ./charts/postgres \
  --namespace shared-services --create-namespace
```

Credentials are stored in K8s secrets. forge-ui connects via:
```
postgresql://forge:<password>@postgres.shared-services.svc.cluster.local:5432/forge_ui
```

### Model Proxy

```bash
helm install model-proxy ./charts/model-proxy \
  --namespace shared-services
```

Routes AI requests to configured providers (OpenAI, Anthropic, local models). forge-ui reads provider config from the `ai_providers` DB table.

---

## Deploying forge-ui

### First Install (Helm)

```bash
helm install forge-ui ./charts/forge-ui \
  --namespace forge-ui --create-namespace \
  --set env.DATABASE_URL="postgresql://forge:forgepassword@postgres.shared-services.svc.cluster.local:5432/forge_ui" \
  --set env.JWT_SECRET="your-jwt-secret"
```

This creates:
- **Deployment** (1 replica by default)
- **Service** (ClusterIP, port 3000)
- **Ingress** (nginx, hosts: `forge.local`, `localhost`)
- **Secret** (JWT secret)
- **ServiceAccount** + RBAC (forge-ui needs K8s API access to manage workspaces)
- **NetworkPolicy** (optional)

### Updating (Image Rollout)

After building a new image and loading it into the cluster:

```bash
# Load image into kind nodes
kind load docker-image forge/forge-ui:v0.1.31-scrum --name desktop

# Rolling update — zero downtime
kubectl set image deployment/forge-ui forge-ui=forge/forge-ui:v0.1.31-scrum -n forge-ui

# Wait for rollout
kubectl rollout status deployment/forge-ui -n forge-ui --timeout=120s
```

The deployment has readiness/liveness probes on `/api/health` — new pods must pass health checks before old pods terminate.

### Quick Deploy Script

The typical workflow for a code change:

```bash
# 1. Build
docker build -t forge/forge-ui:v0.1.XX-scrum -f packages/forge-ui/Dockerfile .

# 2. Load into cluster
kind load docker-image forge/forge-ui:v0.1.XX-scrum --name desktop

# 3. Deploy
kubectl set image deployment/forge-ui forge-ui=forge/forge-ui:v0.1.XX-scrum -n forge-ui

# 4. Verify
kubectl rollout status deployment/forge-ui -n forge-ui
kubectl logs -f deployment/forge-ui -n forge-ui --tail=20
```

---

## Database Migrations

forge-ui runs migrations **automatically on startup**. The migration system is in `src/lib/db.ts` — each migration has an `id`, `name`, and `up` function. They run sequentially and track which ones have been applied.

```typescript
// Migration format (inline in db.ts)
{
  id: "018",
  name: "scrum_board",
  up: async (client) => {
    await client.query(`CREATE TABLE IF NOT EXISTS ...`);
  },
}
```

The startup log shows applied migrations:
```
[forge-ui] Applied migration: 018_scrum_board
[forge-ui] Database migrations complete
```

To add a new migration: add an entry to the `migrations` array in `src/lib/db.ts`. On next deploy, the pod runs it automatically.

---

## Workspace Lifecycle

### How Workspaces Are Created

Workspaces are managed by the **Forge Operator** (running in `forge-operator-system`). It watches custom resources like `Apps` and `ForgeDeployments`.

When a workspace is created:
1. A new **namespace** is created (e.g., `forge-kyle-test`)
2. A **Deployment** is created with the `forge/workspace-agent` image
3. A **PersistentVolumeClaim** is created for `/workspace`
4. A **Service** is created (e.g., `workspace-kyle-test.forge-kyle-test.svc.cluster.local`)
5. The workspace agent URL and auth token are stored in the `workspaces` DB table

### Workspace Agent API

Each workspace runs an agent on port 8090. Auth is via Bearer token:

```bash
# Health check (no auth)
curl http://workspace-kyle-test.forge-kyle-test.svc.cluster.local:8090/health

# List files
curl -H "Authorization: Bearer <token>" \
  http://workspace-kyle-test.forge-kyle-test.svc.cluster.local:8090/files

# Read a file
curl -H "Authorization: Bearer <token>" \
  http://workspace-kyle-test.forge-kyle-test.svc.cluster.local:8090/files/content?path=README.md

# Write a file
curl -X PUT -H "Authorization: Bearer <token>" -H "Content-Type: text/plain" \
  http://workspace-kyle-test.forge-kyle-test.svc.cluster.local:8090/files/content?path=hello.txt \
  -d "Hello world"

# Execute a command
curl -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  http://workspace-kyle-test.forge-kyle-test.svc.cluster.local:8090/execute \
  -d '{"command": "npm test"}'
```

### Security Boundaries

- Each workspace gets its **own namespace** — K8s RBAC ensures namespace isolation
- The workspace agent requires a **Bearer token** stored as a K8s secret
- **Path traversal protection**: all file operations are constrained to `/workspace/`
- The forge-ui service account can only access workspace namespaces it manages
- Network policies can restrict cross-namespace traffic

---

## Networking

```
Browser
  │
  ▼
ingress-nginx (LoadBalancer / NodePort)
  │  Hosts: forge.local, localhost
  │  proxy-buffering: off (for AI streaming)
  │
  ▼
ws-proxy (forge-ui namespace, port 8080)
  │  Authenticates requests (JWT cookie → x-user-id header)
  │  Proxies HTTP + WebSocket
  │
  ▼
forge-ui (port 3000)
  │  Reads x-user-id from header
  │  Connects to:
  │    ├── postgres.shared-services:5432
  │    ├── model-proxy.shared-services:8080
  │    └── workspace-<name>.forge-<name>:8090 (per-workspace agent)
```

### Ingress Configuration

The nginx ingress is configured for AI streaming:
```yaml
annotations:
  nginx.ingress.kubernetes.io/proxy-buffering: "off"
  nginx.ingress.kubernetes.io/proxy-cache: "off"
  nginx.ingress.kubernetes.io/chunked-transfer-encoding: "true"
```

### ws-proxy

The `ws-proxy` package authenticates incoming requests (validates the `forge_session` JWT cookie, sets the `x-user-id` header) and proxies them to the forge-ui service. This separation allows:
- JWT validation at the edge
- WebSocket upgrade handling for terminals
- Request logging and audit trail

---

## Configuration

### Environment Variables (forge-ui)

| Variable | Description | Default |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string | Required |
| `JWT_SECRET` | Secret for signing session cookies | Required |
| `ADMIN_PASSWORD` | Default admin password | `admin` |
| `MODEL_PROXY_URL` | AI model proxy endpoint | `http://model-proxy.shared-services:8080/v1` |
| `GATEWAY_API_URL` | API gateway endpoint | `http://gateway-api.shared-services:8080/gateway` |
| `FORGE_UI_NAMESPACE` | K8s namespace forge-ui runs in | `forge-ui` |
| `WORKSPACE_AGENT_IMAGE` | Image used for workspace pods | `forge/workspace-agent:latest` |
| `NODE_TLS_REJECT_UNAUTHORIZED` | Disable TLS verification (dev) | `0` |
| `FORGE_COOKIE_SECURE` | Set Secure flag on cookies | `false` |

### Secrets

- `forge-ui-jwt` secret contains the `JWT_SECRET` value
- Workspace agent tokens are generated per-workspace and stored in the DB
- Database credentials are in the `postgres` chart's secrets

---

## Testing a Deployment

```bash
# Check pod health
kubectl get pods -n forge-ui
kubectl logs -f deployment/forge-ui -n forge-ui --tail=20

# Test the health endpoint
kubectl exec -n forge-ui deploy/forge-ui -- curl -s http://localhost:3000/api/health

# Test AI streaming (from inside the cluster)
NEW_POD=$(kubectl get pods -n forge-ui -l app.kubernetes.io/name=forge-ui -o jsonpath='{.items[0].metadata.name}')
kubectl exec -n forge-ui $NEW_POD -- node -e "
const http = require('http');
const req = http.request({
  hostname: 'localhost', port: 3000,
  path: '/api/workspaces/<workspace-id>/chat/ai',
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Cookie': 'forge_session=<jwt>' }
}, (res) => {
  res.on('data', (chunk) => process.stdout.write(chunk.toString()));
  res.on('end', () => process.stdout.write('\n'));
});
req.write(JSON.stringify({ messages: [{role:'user',content:'Hello'}] }));
req.end();
"

# Verify workspace agent
kubectl exec -n forge-kyle-test deploy/workspace-kyle-test -- \
  curl -s -H "Authorization: Bearer <token>" http://localhost:8090/health
```

---

## Common Operations

### Scale forge-ui
```bash
kubectl scale deployment/forge-ui --replicas=3 -n forge-ui
```

### Rollback a bad deploy
```bash
kubectl rollout undo deployment/forge-ui -n forge-ui
```

### View resource usage
```bash
kubectl top pods -n forge-ui
```

### Connect to PostgreSQL
```bash
kubectl exec -n shared-services postgres-0 -- psql -U forge -d forge_ui
```

### Access a workspace container
```bash
kubectl exec -it -n forge-kyle-test deploy/workspace-kyle-test -- /bin/sh
```

---

## Image Tagging Convention

```
forge/forge-ui:v0.1.XX-scrum     — scrum/agentic feature builds
forge/forge-ui:latest             — latest stable (set via Helm values)
forge/workspace-agent:latest      — workspace agent
forge/ws-proxy:latest             — WebSocket proxy
forge/model-proxy:latest          — AI model proxy
```

During active development, we use `kubectl set image` to pin specific tags. The Helm chart's `values.yaml` defaults to `latest` for fresh installs.
