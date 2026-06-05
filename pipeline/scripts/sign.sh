#!/bin/bash
# ============================================================
# sign.sh — Forge image signer
# Signs container images with cosign for supply chain security.
# Usage: ./sign.sh <image>
# Example: ./sign.sh harbor.forge.sh/platform/app:abc1234
# ============================================================

set -euo pipefail

# ── Config ──────────────────────────────────────────────────
COSIGN_KEY="${COSIGN_KEY:-}"
COSIGN_PASSWORD="${COSIGN_PASSWORD:-}"
COSIGN_KEYLESS="${COSIGN_KEYLESS:-false}"

# ── Args ────────────────────────────────────────────────────
IMAGE="${1:?Usage: sign.sh <image>}"

# ── Colors ──────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

log()  { echo -e "${CYAN}[sign]${NC} $1"; }
ok()   { echo -e "${GREEN}[sign]${NC} $1"; }
warn() { echo -e "${YELLOW}[sign]${NC} $1"; }
err()  { echo -e "${RED}[sign]${NC} $1"; }

# ── Checks ──────────────────────────────────────────────────
check_prereqs() {
    if ! command -v cosign &>/dev/null; then
        err "cosign is not installed"
        err "Install: https://github.com/sigstore/cosign"
        exit 1
    fi

    if ! command -v docker &>/dev/null; then
        err "docker is not installed"
        exit 1
    fi
}

# ── Sign image ──────────────────────────────────────────────
sign_image() {
    log "Signing image: ${IMAGE}"

    if [ "${COSIGN_KEYLESS}" = "true" ]; then
        # Keyless signing (OIDC-based)
        log "Using keyless signing mode"
        cosign sign "${IMAGE}" \
            --yes
    elif [ -n "${COSIGN_KEY}" ]; then
        # Key-based signing
        log "Using key-based signing"
        cosign sign \
            --key "${COSIGN_KEY}" \
            --yes \
            "${IMAGE}"
    else
        # Try environment variable-based signing
        if [ -n "${COSIGN_PRIVATE_KEY:-}" ]; then
            log "Using environment variable key"
            export COSIGN_PRIVATE_KEY
            cosign sign \
                --key env://COSIGN_PRIVATE_KEY \
                --yes \
                "${IMAGE}"
        else
            err "No signing key available"
            err "Set COSIGN_KEY (file path), COSIGN_PRIVATE_KEY (env), or COSIGN_KEYLESS=true"
            exit 1
        fi
    fi

    ok "Image signed: ${IMAGE}"
}

# ── Verify signature ───────────────────────────────────────
verify_signature() {
    log "Verifying signature for: ${IMAGE}"

    if [ -n "${COSIGN_PUBLIC_KEY:-}" ]; then
        cosign verify \
            --key "${COSIGN_PUBLIC_KEY}" \
            "${IMAGE}"
    else
        # Keyless verification
        cosign verify \
            "${IMAGE}"
    fi

    ok "Signature verified for: ${IMAGE}"
}

# ── Sign SBOM (optional) ───────────────────────────────────
sign_sbom() {
    local sbom_file="${1:-sbom.json}"

    if [ ! -f "${sbom_file}" ]; then
        warn "SBOM file not found: ${sbom_file} — skipping SBOM signing"
        return
    fi

    log "Signing SBOM: ${sbom_file}"

    if [ "${COSIGN_KEYLESS}" = "true" ]; then
        cosign attest-blob "${sbom_file}" \
            --type cyclonedx \
            --yes
    elif [ -n "${COSIGN_KEY:-}" ]; then
        cosign attest-blob "${sbom_file}" \
            --key "${COSIGN_KEY}" \
            --type cyclonedx \
            --yes
    fi

    ok "SBOM signed: ${sbom_file}.sig"
}

# ── Main ────────────────────────────────────────────────────
main() {
    echo ""
    echo "╔═══════════════════════════════════════════╗"
    echo "║        Forge Image Signer (cosign)        ║"
    echo "╚═══════════════════════════════════════════╝"
    echo ""
    echo "Image: ${IMAGE}"
    echo ""

    check_prereqs

    # Ensure image is pulled locally
    if ! docker image inspect "${IMAGE}" &>/dev/null; then
        log "Pulling image: ${IMAGE}"
        docker pull "${IMAGE}"
    fi

    sign_image
    verify_signature
    sign_sbom "${2:-}"

    echo ""
    ok "Signing complete for ${IMAGE}"
}

main "$@"
