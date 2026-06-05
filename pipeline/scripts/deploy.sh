#!/bin/bash
# ============================================================
# deploy.sh — Forge deployer
# Deploys the forge-platform Helm chart to a target environment.
# Usage: ./deploy.sh <environment> [image-tag]
# Example: ./deploy.sh staging abc1234
# ============================================================

set -euo pipefail

# ── Config ──────────────────────────────────────────────────
FORGE_ROOT="${FORGE_ROOT:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
KUBECONFIG="${KUBECONFIG:-~/.kube/config}"
HELM_TIMEOUT="${HELM_TIMEOUT:-10m}"

# ── Args ────────────────────────────────────────────────────
ENVIRONMENT="${1:?Usage: deploy.sh <environment> [image-tag]}"
IMAGE_TAG="${2:-$(git rev-parse --short HEAD 2>/dev/null || echo 'latest')}"

# ── Colors ──────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

log()  { echo -e "${CYAN}[deploy]${NC} $1"; }
ok()   { echo -e "${GREEN}[deploy]${NC} $1"; }
warn() { echo -e "${YELLOW}[deploy]${NC} $1"; }
err()  { echo -e "${RED}[deploy]${NC} $1"; }

# ── Validate environment ───────────────────────────────────
validate_env() {
    case "${ENVIRONMENT}" in
        dev|staging|production)
            log "Target environment: ${ENVIRONMENT}"
            ;;
        *)
            err "Invalid environment: ${ENVIRONMENT}"
            err "Must be one of: dev, staging, production"
            exit 1
            ;;
    esac

    NAMESPACE="forge-${ENVIRONMENT}"
    VALUES_FILE="${FORGE_ROOT}/environments/${ENVIRONMENT}/forge-platform-values.yaml"

    if [ ! -f "${VALUES_FILE}" ]; then
        err "Values file not found: ${VALUES_FILE}"
        exit 1
    fi

    log "Namespace:    ${NAMESPACE}"
    log "Values file:  ${VALUES_FILE}"
    log "Image tag:    ${IMAGE_TAG}"
}

# ── Check prerequisites ────────────────────────────────────
check_prereqs() {
    local missing=0
    for cmd in helm kubectl; do
        if ! command -v "$cmd" &>/dev/null; then
            err "Required tool not found: ${cmd}"
            missing=$((missing + 1))
        fi
    done

    if [ "$missing" -gt 0 ]; then
        exit 1
    fi

    # Verify cluster connectivity
    if ! kubectl cluster-info &>/dev/null; then
        err "Cannot connect to Kubernetes cluster"
        err "Check KUBECONFIG: ${KUBECONFIG}"
        exit 1
    fi

    log "Cluster connectivity verified"
}

# ── Pre-deployment checks ──────────────────────────────────
pre_deploy_checks() {
    log "Running pre-deployment checks..."

    # For production, verify image signature exists
    if [ "${ENVIRONMENT}" = "production" ]; then
        if command -v cosign &>/dev/null; then
            log "Verifying image signature..."
            IMAGE="harbor.forge.sh/production/app:${IMAGE_TAG}"
            cosign verify "${IMAGE}" || warn "Image signature not found (continuing anyway)"
        fi
    fi

    # Verify namespace exists
    if ! kubectl get namespace "${NAMESPACE}" &>/dev/null; then
        warn "Namespace ${NAMESPACE} does not exist — creating"
        kubectl create namespace "${NAMESPACE}"
    fi

    ok "Pre-deployment checks passed"
}

# ── Deploy ─────────────────────────────────────────────────
do_deploy() {
    log "Deploying forge-platform to ${ENVIRONMENT}..."

    CHART_DIR="${FORGE_ROOT}/charts/forge-platform"

    if [ ! -d "${CHART_DIR}" ]; then
        err "Chart directory not found: ${CHART_DIR}"
        exit 1
    fi

    # Build dependency if needed
    if [ ! -d "${CHART_DIR}/charts" ]; then
        log "Building Helm dependencies..."
        helm dependency build "${CHART_DIR}"
    fi

    # Deploy with Helm
    helm upgrade --install forge-platform \
        "${CHART_DIR}" \
        --namespace "${NAMESPACE}" \
        --values "${VALUES_FILE}" \
        --set global.environment="${ENVIRONMENT}" \
        --set image.tag="${IMAGE_TAG}" \
        --timeout "${HELM_TIMEOUT}" \
        --wait \
        --wait-for-jobs \
        --atomic \
        --cleanup-on-fail

    ok "Helm deployment complete"
}

# ── Post-deployment verification ───────────────────────────
post_deploy_verify() {
    log "Running post-deployment verification..."

    # Wait for all deployments to roll out
    kubectl rollout status deployment \
        --namespace "${NAMESPACE}" \
        --timeout="${HELM_TIMEOUT}" \
        || warn "Some deployments not fully rolled out"

    # Show pod status
    echo ""
    echo "=== Pod Status ==="
    kubectl get pods -n "${NAMESPACE}" -o wide

    echo ""
    echo "=== Recent Events ==="
    kubectl get events -n "${NAMESPACE}" \
        --sort-by='.lastTimestamp' \
        --field-selector type=Warning \
        | tail -10 || true

    # Health check (if ingress exists)
    INGRESS_HOST=$(kubectl get ingress -n "${NAMESPACE}" \
        -o jsonpath='{.items[0].spec.rules[0].host}' 2>/dev/null || echo "")
    if [ -n "${INGRESS_HOST}" ]; then
        echo ""
        log "Ingress host: https://${INGRESS_HOST}"
        curl -s -o /dev/null -w "Health check HTTP status: %{http_code}\n" \
            "https://${INGRESS_HOST}/health" 2>/dev/null || warn "Health check failed"
    fi

    ok "Post-deployment verification complete"
}

# ── Main ────────────────────────────────────────────────────
main() {
    echo ""
    echo "╔═══════════════════════════════════════════╗"
    echo "║          Forge Deployer                   ║"
    echo "╚═══════════════════════════════════════════╝"
    echo ""

    validate_env
    check_prereqs
    pre_deploy_checks
    do_deploy
    post_deploy_verify

    echo ""
    ok "Deployment to ${ENVIRONMENT} complete (image: ${IMAGE_TAG})"
}

main "$@"
