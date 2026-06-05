#!/bin/bash
# ============================================================
# Forge Dev Container Init Script
# Sets up environment variables, auto-discovers cluster
# endpoints, and configures developer tooling.
# ============================================================

set -euo pipefail

# ── Colors ──────────────────────────────────────────────────
FORGE_CYAN='\033[0;36m'
FORGE_GREEN='\033[0;32m'
FORGE_YELLOW='\033[1;33m'
FORGE_RED='\033[0;31m'
FORGE_RESET='\033[0m'

log_info()  { echo -e "${FORGE_CYAN}[forge]${FORGE_RESET} $1"; }
log_ok()    { echo -e "${FORGE_GREEN}[forge]${FORGE_RESET} $1"; }
log_warn()  { echo -e "${FORGE_YELLOW}[forge]${FORGE_RESET} $1"; }
log_error() { echo -e "${FORGE_RED}[forge]${FORGE_RESET} $1"; }

# ── Environment Detection ───────────────────────────────────
detect_environment() {
    if [ -f /workspace/.forge-env ]; then
        source /workspace/.forge-env
        log_info "Loaded environment from /workspace/.forge-env"
    fi

    # Defaults
    export FORGE_ENV="${FORGE_ENV:-dev}"
    export FORGE_NAMESPACE="${FORGE_NAMESPACE:-forge-${FORGE_ENV}}"
    export FORGE_CLUSTER_NAME="${FORGE_CLUSTER_NAME:-forge-${FORGE_ENV}}"

    log_info "Forge Environment: ${FORGE_ENV}"
    log_info "Target Namespace:  ${FORGE_NAMESPACE}"
}

# ── Kubernetes Cluster Discovery ────────────────────────────
discover_cluster() {
    if command -v kubectl &> /dev/null; then
        if kubectl config current-context &> /dev/null 2>&1; then
            export KUBE_CONTEXT=$(kubectl config current-context)
            log_ok "Kubernetes context: ${KUBE_CONTEXT}"
        else
            log_warn "No Kubernetes context set. Configure with: kubectl config use-context <cluster>"
        fi
    else
        log_warn "kubectl not found. Skipping cluster discovery."
    fi
}

# ── Forge CLI Auto-Discovery ────────────────────────────────
discover_forge_cli() {
    if [ -f /workspace/forge ]; then
        export PATH="/workspace:${PATH}"
        log_ok "Found local forge CLI in workspace"
    elif command -v forge &> /dev/null; then
        log_ok "forge CLI available in PATH: $(which forge)"
    else
        log_warn "forge CLI not found. Mount or build it in /workspace/forge"
    fi
}

# ── Tool Version Checks ─────────────────────────────────────
check_tool_versions() {
    log_info "Tool versions:"

    echo "  node:     $(node --version 2>/dev/null || echo 'not found')"
    echo "  npm:      $(npm --version 2>/dev/null || echo 'not found')"
    echo "  go:       $(go version 2>/dev/null || echo 'not found')"
    echo "  python:   $(python3 --version 2>/dev/null || echo 'not found')"
    echo "  kubectl:  $(kubectl version --client --short 2>/dev/null || echo 'not found')"
    echo "  helm:     $(helm version --short 2>/dev/null || echo 'not found')"
    echo "  kustomize: $(kustomize version --short 2>/dev/null || echo 'not found')"
    echo "  trivy:    $(trivy --version 2>/dev/null | head -1 || echo 'not found')"
    echo "  grype:    $(grype version 2>/dev/null || echo 'not found')"
    echo "  syft:     $(syft version 2>/dev/null || echo 'not found')"
    echo "  cosign:   $(cosign version 2>/dev/null | head -1 || echo 'not found')"
    echo "  opa:      $(opa version 2>/dev/null | head -1 || echo 'not found')"
    echo "  kind:     $(kind version 2>/dev/null || echo 'not found')"
}

# ── Git Configuration ───────────────────────────────────────
setup_git() {
    if [ -n "${GIT_USER_NAME:-}" ]; then
        git config --global user.name "${GIT_USER_NAME}"
    fi
    if [ -n "${GIT_USER_EMAIL:-}" ]; then
        git config --global user.email "${GIT_USER_EMAIL}"
    fi
    git config --global init.defaultBranch main
    git config --global pull.rebase true
    git config --global fetch.prune true
}

# ── Shell Aliases and Helper Functions ──────────────────────
setup_aliases() {
    # Forge CLI shortcuts
    alias fstatus="forge status"
    alias fdeploy="forge deploy"
    alias fscan="forge scan"
    alias flogs="forge logs"
    alias ftail="forge logs --tail"

    # Kubernetes shortcuts
    alias k="kubectl"
    alias kgp="kubectl get pods"
    alias kgs="kubectl get services"
    alias kgd="kubectl get deployments"
    alias kaf="kubectl apply -f"
    alias kdf="kubectl delete -f"

    # Helm shortcuts
    alias hl="helm list"
    alias hls="helm list --all-namespaces"

    # Navigation
    alias workspace="cd /workspace"
    alias charts="cd /workspace/charts"
    alias policies="cd /workspace/policies"
    alias environments="cd /workspace/environments"
}

# ── Main ────────────────────────────────────────────────────
main() {
    echo ""
    echo -e "${FORGE_CYAN}╔═══════════════════════════════════════════╗${FORGE_RESET}"
    echo -e "${FORGE_CYAN}║    SecureAI Forge Development Container  ║${FORGE_RESET}"
    echo -e "${FORGE_CYAN}║           Version 2026.5.0               ║${FORGE_RESET}"
    echo -e "${FORGE_CYAN}╚═══════════════════════════════════════════╝${FORGE_RESET}"
    echo ""

    detect_environment
    discover_cluster
    discover_forge_cli
    echo ""
    check_tool_versions
    setup_git
    setup_aliases

    echo ""
    log_ok "Forge dev container initialized. Happy coding!"
    echo ""
}

main "$@"
