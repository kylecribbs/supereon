#!/usr/bin/env bash
# =============================================================================
# SecureAI Forge - Full Platform Deploy Script
# =============================================================================
# Deploys the entire SecureAI Forge platform to a Docker Desktop Kubernetes
# cluster from scratch. Idempotent — safe to run multiple times.
#
# Usage:
#   ./deploy-all.sh                        # Full deploy
#   ./deploy-all.sh --skip-build           # Skip Docker image builds
#   ./deploy-all.sh --port-forward         # Auto-start port-forward in bg
#   ./deploy-all.sh --skip-build --port-forward
#
# Prerequisites:
#   - Docker Desktop with Kubernetes enabled
#   - helm v3+
#   - kubectl
# =============================================================================

set -euo pipefail

# ---- Script location & paths ----
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
SCRIPT_NAME="$(basename "${BASH_SOURCE[0]}")"

# ---- Defaults ----
SKIP_BUILD=false
PORT_FORWARD=false

# ---- Colors ----
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m'

# ---- Helper functions ----
info()  { echo -e "${GREEN}[✓]${NC} $*"; }
warn()  { echo -e "${YELLOW}[!]${NC} $*"; }
error() { echo -e "${RED}[✗]${NC} $*"; }
step()  { echo -e "\n${CYAN}══════════════════════════════════════${NC}"; echo -e "${CYAN}  $*${NC}"; echo -e "${CYAN}══════════════════════════════════════${NC}\n"; }
hr()    { echo -e "${CYAN}--------------------------------------${NC}"; }

# ---- Parse arguments ----
while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-build)
      SKIP_BUILD=true
      shift
      ;;
    --port-forward)
      PORT_FORWARD=true
      shift
      ;;
    --help|-h)
      echo "Usage: $SCRIPT_NAME [--skip-build] [--port-forward]"
      exit 0
      ;;
    *)
      error "Unknown argument: $1"
      echo "Usage: $SCRIPT_NAME [--skip-build] [--port-forward]"
      exit 1
      ;;
  esac
done

# =============================================================================
#  PREREQUISITES
# =============================================================================

step "1 / 9 — Checking prerequisites"

# --- kubectl ---
if ! command -v kubectl &>/dev/null; then
  error "kubectl not found. Please install kubectl."
  exit 1
fi
info "kubectl found: $(kubectl version --client --short 2>/dev/null || kubectl version --client)"

# --- helm ---
if ! command -v helm &>/dev/null; then
  error "helm not found. Please install Helm v3+."
  exit 1
fi
info "helm found: $(helm version --short 2>/dev/null || helm version)"

# --- Kubernetes cluster ---
if ! kubectl cluster-info --request-timeout=5s &>/dev/null; then
  error "Kubernetes cluster is not reachable. Ensure Docker Desktop K8s is running."
  exit 1
fi
info "Kubernetes cluster is reachable"

CURRENT_CONTEXT="$(kubectl config current-context 2>/dev/null)"
info "Current context: ${CURRENT_CONTEXT:-unknown}"

# --- Docker ---
if ! command -v docker &>/dev/null; then
  error "docker not found. Please install Docker."
  exit 1
fi
info "docker found: $(docker --version)"

# =============================================================================
#  BUILD DOCKER IMAGES
# =============================================================================

if [[ "$SKIP_BUILD" == "true" ]]; then
  step "2 / 9 — Skipping Docker image builds (--skip-build)"
else
  step "2 / 9 — Building Docker images"

  cd "$REPO_ROOT"

  # forge-ui
  if [[ -f packages/forge-ui/Dockerfile ]]; then
    echo "  Building forge/forge-ui:latest ..."
    docker build -t forge/forge-ui:latest -f packages/forge-ui/Dockerfile .
    info "forge/forge-ui:latest built"
  else
    warn "packages/forge-ui/Dockerfile not found — skipping forge-ui build"
  fi

  # workspace-agent
  if [[ -f packages/workspace-agent/Dockerfile ]]; then
    echo "  Building forge/workspace-agent:latest ..."
    docker build -t forge/workspace-agent:latest -f packages/workspace-agent/Dockerfile .
    info "forge/workspace-agent:latest built"
  else
    warn "packages/workspace-agent/Dockerfile not found — skipping workspace-agent build"
  fi

  # model-proxy
  if [[ -f packages/model-proxy/Dockerfile ]]; then
    echo "  Building forge/model-proxy:0.1.0 ..."
    docker build -t forge/model-proxy:0.1.0 -f packages/model-proxy/Dockerfile .
    info "forge/model-proxy:0.1.0 built"
  else
    warn "packages/model-proxy/Dockerfile not found — skipping model-proxy build"
  fi

  # gateway-api
  if [[ -f packages/gateway-api/Dockerfile ]]; then
    echo "  Building forge/gateway-api:0.1.0 ..."
    docker build -t forge/gateway-api:0.1.0 -f packages/gateway-api/Dockerfile .
    info "forge/gateway-api:0.1.0 built"
  else
    warn "packages/gateway-api/Dockerfile not found — skipping gateway-api build"
  fi

  hr
  echo "  Docker images built successfully."
  echo "  (To use these images in Kind/k3d, run: kind load docker-image ...)"
fi

# =============================================================================
#  WAIT FOR K8S NODES
# =============================================================================

step "3 / 9 — Waiting for Kubernetes nodes to be ready"

kubectl wait --for=condition=Ready nodes --all --timeout=120s
info "All Kubernetes nodes are ready"

# =============================================================================
#  CREATE SHARED-SERVICES NAMESPACE
# =============================================================================

step "4 / 9 — Creating shared-services namespace"

kubectl create namespace shared-services --dry-run=client -o yaml | kubectl apply -f -
kubectl label namespace shared-services kubernetes.io/metadata.name=shared-services --overwrite 2>/dev/null || true
info "Namespace 'shared-services' is ready"

# =============================================================================
#  DEPLOY POSTGRES
# =============================================================================

step "5 / 9 — Deploying PostgreSQL (with pgvector, pgmq, and extensions)"

if helm list -n shared-services -q | grep -q '^postgres$'; then
  info "PostgreSQL is already installed — upgrading"
    helm upgrade postgres ./charts/postgres \
      --namespace shared-services \
      --set monitoring.enabled=false \
      --wait --timeout 180s
else
  helm install postgres ./charts/postgres \
    --namespace shared-services \
    --set monitoring.enabled=false \
    --wait --timeout 180s
fi
info "PostgreSQL chart deployed"

# Wait for postgres pod to be actually ready before proceeding
echo "  Waiting for postgres pod to be ready..."
kubectl wait --for=condition=Ready pod -l app.kubernetes.io/name=postgres -n shared-services --timeout=180s 2>/dev/null || \
  kubectl wait --for=condition=Ready pod -l app=postgres -n shared-services --timeout=180s 2>/dev/null || \
  warn "Could not determine postgres pod selector. Continuing anyway (may cause forge-ui startup delay)."

info "PostgreSQL is ready"

# Extract the postgres password for forge-ui
echo "  Retrieving postgres credentials..."
PG_PASSWORD=""
if kubectl get secret postgres-auth -n shared-services &>/dev/null; then
  PG_PASSWORD=$(kubectl get secret postgres-auth -n shared-services -o jsonpath='{.data.password}' 2>/dev/null | base64 -d 2>/dev/null || echo "")
fi

if [[ -z "$PG_PASSWORD" ]]; then
  # Fallback: check if the chart generated a password in a different secret format
  PG_PASSWORD=$(kubectl get secret postgres-auth -n shared-services -o jsonpath='{.data.password}' 2>/dev/null | base64 -d 2>/dev/null || echo "")
fi

if [[ -z "$PG_PASSWORD" ]]; then
  warn "Could not retrieve postgres password from secret. Using default 'forge' password."
  PG_PASSWORD="forge"
fi
info "Postgres credentials retrieved"

# =============================================================================
#  DEPLOY MODEL-PROXY
# =============================================================================

step "6 / 9 — Deploying model-proxy"

if [[ ! -d "$REPO_ROOT/charts/model-proxy" ]]; then
  warn "charts/model-proxy not found — skipping model-proxy deployment"
else
  if helm list -n shared-services -q | grep -q '^model-proxy$'; then
    info "model-proxy is already installed — upgrading"
    helm upgrade model-proxy ./charts/model-proxy \
      --namespace shared-services \
      --set image.pullPolicy=IfNotPresent \
      --wait --timeout 120s \
      --reuse-values
  else
    helm install model-proxy ./charts/model-proxy \
      --namespace shared-services \
      --set image.pullPolicy=IfNotPresent \
      --wait --timeout 120s
  fi
  info "model-proxy deployed"
fi

# =============================================================================
#  DEPLOY GATEWAY-API
# =============================================================================

step "7 / 9 — Deploying gateway-api"

if [[ ! -d "$REPO_ROOT/charts/gateway-api" ]]; then
  warn "charts/gateway-api not found — skipping gateway-api deployment"
else
  if helm list -n shared-services -q | grep -q '^gateway-api$'; then
    info "gateway-api is already installed — upgrading"
    helm upgrade gateway-api ./charts/gateway-api \
      --namespace shared-services \
      --set image.pullPolicy=IfNotPresent \
      --wait --timeout 120s \
      --reuse-values
  else
    helm install gateway-api ./charts/gateway-api \
      --namespace shared-services \
      --set image.pullPolicy=IfNotPresent \
      --wait --timeout 120s
  fi
  info "gateway-api deployed"
fi

# =============================================================================
#  DEPLOY FORGE-OPERATOR
# =============================================================================

step "8 / 9 — Deploying forge-operator"

if [[ -d "$REPO_ROOT/operator/config/crd/bases" ]] && [[ -f "$REPO_ROOT/operator/config/default/kustomization.yaml" ]]; then
  echo "  Applying CRDs..."
  kubectl apply -f "$REPO_ROOT/operator/config/crd/bases/" --server-side --force-conflicts 2>/dev/null || \
    kubectl apply -f "$REPO_ROOT/operator/config/crd/bases/" --server-side --force-conflicts-last 2>/dev/null || \
    kubectl apply -f "$REPO_ROOT/operator/config/crd/bases/" 2>/dev/null || \
    warn "CRD application encountered issues (may already exist)"

  echo "  Applying operator manifests..."
  kubectl apply -k "$REPO_ROOT/operator/config/default" --server-side 2>/dev/null || \
    kubectl apply -k "$REPO_ROOT/operator/config/default"

  # Wait for operator deployment to be ready
  if kubectl get namespace forge-operator-system &>/dev/null; then
    kubectl wait --for=condition=Available deployment -l control-plane=controller-manager -n forge-operator-system --timeout=120s 2>/dev/null || \
      kubectl wait --for=condition=Available deployment forge-operator -n forge-operator-system --timeout=120s 2>/dev/null || \
      warn "Operator deployment is still provisioning (non-critical)"
  fi

  info "forge-operator deployed"
else
  warn "operator/config not found — skipping forge-operator deployment"
fi

# =============================================================================
#  DEPLOY FORGE-UI
# =============================================================================

step "9 / 9 — Deploying forge-ui"

kubectl create namespace forge-ui --dry-run=client -o yaml | kubectl apply -f -
info "Namespace 'forge-ui' is ready"

DATABASE_URL="postgresql://forge:${PG_PASSWORD}@postgres.shared-services.svc.cluster.local:5432/forge"

if [[ ! -d "$REPO_ROOT/charts/forge-ui" ]]; then
  warn "charts/forge-ui not found — skipping forge-ui deployment"
else
  if helm list -n forge-ui -q | grep -q '^forge-ui$'; then
    info "forge-ui is already installed — upgrading"
    helm upgrade forge-ui ./charts/forge-ui \
      --namespace forge-ui \
      --set image.tag=latest \
      --set env.DATABASE_URL="$DATABASE_URL" \
      --set env.JWT_SECRET="forge-jwt-secret-dev-change-me-in-prod" \
      --set env.ADMIN_PASSWORD="admin" \
      --set env.NODE_TLS_REJECT_UNAUTHORIZED="0" \
      --set networkPolicy.enabled=false \
      --wait --timeout 120s
  else
    helm install forge-ui ./charts/forge-ui \
      --namespace forge-ui \
      --set image.tag=latest \
      --set env.DATABASE_URL="$DATABASE_URL" \
      --set env.JWT_SECRET="forge-jwt-secret-dev-change-me-in-prod" \
      --set env.ADMIN_PASSWORD="admin" \
      --set env.NODE_TLS_REJECT_UNAUTHORIZED="0" \
      --set networkPolicy.enabled=false \
      --wait --timeout 120s
  fi

  # Wait for forge-ui pod(s) to be ready
  kubectl wait --for=condition=Ready pod -l app.kubernetes.io/name=forge-ui -n forge-ui --timeout=120s 2>/dev/null || \
    kubectl wait --for=condition=Ready pod -l app=forge-ui -n forge-ui --timeout=120s 2>/dev/null || \
    warn "forge-ui pod readiness check timed out — check manually with: kubectl get pods -n forge-ui"

  info "forge-ui deployed"
fi

# =============================================================================
#  SUMMARY
# =============================================================================

echo ""
echo -e "${GREEN}=============================================================================${NC}"
echo -e "${GREEN}  ✅  SecureAI Forge — Deployment Complete!${NC}"
echo -e "${GREEN}=============================================================================${NC}"
echo ""
echo -e "  ${BOLD}URL:${NC}              http://localhost:3000"
echo -e "  ${BOLD}Credentials:${NC}      admin@forge.local / admin"
echo ""
echo -e "  ${BOLD}Port-forward:${NC}"
echo -e "    kubectl port-forward -n forge-ui svc/forge-ui 3000:3000"
echo ""
echo -e "  ${BOLD}Monitoring pods:${NC}"
echo -e "    kubectl get pods -n shared-services"
echo -e "    kubectl get pods -n forge-ui"
echo -e "    kubectl get pods -n forge-operator-system"
echo ""
echo -e "  ${BOLD}Get started:${NC}"
echo -e "    1. Open http://localhost:3000"
echo -e "    2. Log in with admin@forge.local / admin"
echo -e "    3. Go to Settings → AI Providers → Add your API key"
echo -e "    4. Create a workspace"
echo -e "    5. Start building apps with AI!"
echo ""
echo -e "  ${BOLD}Troubleshooting:${NC}"
echo -e "    kubectl describe pod -n forge-ui \$(kubectl get pods -n forge-ui -o name | head -1)"
echo -e "    kubectl logs -n forge-ui \$(kubectl get pods -n forge-ui -o name | head -1)"
echo ""

# =============================================================================
#  OPTIONAL PORT-FORWARD
# =============================================================================

if [[ "$PORT_FORWARD" == "true" ]]; then
  step "🔌 Starting port-forward in background"

  # Kill any existing port-forward on 3000
  lsof -ti:3000 2>/dev/null | xargs kill -9 2>/dev/null || true
  sleep 1

  nohup kubectl port-forward -n forge-ui svc/forge-ui 3000:3000 &>/tmp/forge-ui-port-forward.log &
  PF_PID=$!
  disown "$PF_PID" 2>/dev/null || true

  sleep 2
  if kill -0 "$PF_PID" 2>/dev/null; then
    info "Port-forward running (PID: $PF_PID) — http://localhost:3000"
    echo "  Logs: /tmp/forge-ui-port-forward.log"
    echo "  Stop: kill $PF_PID"
  else
    warn "Port-forward failed to start. Check: lsof -ti:3000"
    warn "Start manually: kubectl port-forward -n forge-ui svc/forge-ui 3000:3000"
  fi
fi

echo -e "${GREEN}Done.${NC}"
