#!/bin/bash
# ============================================================
# build.sh — Forge image builder
# Builds a Docker image with proper labels and pushes to registry.
# Usage: ./build.sh <image-name> [tag]
# ============================================================

set -euo pipefail

# ── Config ──────────────────────────────────────────────────
REGISTRY="${FORGE_REGISTRY:-harbor.forge.sh/platform}"
NODE_VERSION="${NODE_VERSION:-22}"
PNPM_VERSION="${PNPM_VERSION:-10}"

# ── Args ────────────────────────────────────────────────────
IMAGE_NAME="${1:?Usage: build.sh <image-name> [tag]}"
IMAGE_TAG="${2:-$(git rev-parse --short HEAD 2>/dev/null || echo 'latest')}"
IMAGE_TAG="${IMAGE_TAG:-latest}"

FULL_IMAGE="${REGISTRY}/${IMAGE_NAME}:${IMAGE_TAG}"

# ── Colors ──────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
CYAN='\033[0;36m'
NC='\033[0m'

log()  { echo -e "${CYAN}[build]${NC} $1"; }
ok()   { echo -e "${GREEN}[build]${NC} $1"; }
err()  { echo -e "${RED}[build]${NC} $1"; }

# ── Pre-build checks ──────────────────────────────────────
pre_checks() {
    log "Running pre-build checks..."

    # Check required tools
    command -v docker >/dev/null 2>&1 || { err "docker is required"; exit 1; }
    command -v node >/dev/null 2>&1 || { err "node is required"; exit 1; }
    command -v pnpm >/dev/null 2>&1 || { err "pnpm is required"; exit 1; }

    # Check for uncommitted changes in CI
    if [ -n "${CI:-}" ]; then
        git diff --quiet || { err "Uncommitted changes detected"; exit 1; }
    fi

    ok "Pre-build checks passed"
}

# ── Build application ──────────────────────────────────────
build_app() {
    log "Building application..."

    pnpm install --frozen-lockfile
    pnpm lint
    pnpm format:check
    pnpm typecheck
    pnpm test:coverage

    # Check coverage
    if command -v pnpm coverage:summary &>/dev/null; then
        COVERAGE=$(pnpm coverage:summary 2>/dev/null | grep -oP '\d+\.?\d*(?=%)' | head -1)
        if [ -n "$COVERAGE" ] && [ "$(echo "$COVERAGE < 80" | bc)" -eq 1 ]; then
            err "Coverage ${COVERAGE}% is below 80%"
            exit 1
        fi
        ok "Coverage: ${COVERAGE}%"
    fi

    pnpm build
    ok "Application built successfully"
}

# ── Build Docker image ─────────────────────────────────────
build_image() {
    log "Building Docker image: ${FULL_IMAGE}"

    # Get build metadata
    GIT_SHA=$(git rev-parse HEAD 2>/dev/null || echo "unknown")
    BUILD_DATE=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
    GIT_BRANCH=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "unknown")
    GIT_TAG=$(git describe --tags --always 2>/dev/null || echo "none")

    docker build \
        --build-arg NODE_VERSION="${NODE_VERSION}" \
        --label "org.opencontainers.image.source=${GITHUB_SERVER_URL:-unknown}/${GITHUB_REPOSITORY:-unknown}" \
        --label "org.opencontainers.image.revision=${GIT_SHA}" \
        --label "org.opencontainers.image.created=${BUILD_DATE}" \
        --label "org.opencontainers.image.version=${IMAGE_TAG}" \
        --label "forge.sh/branch=${GIT_BRANCH}" \
        --label "forge.sh/tag=${GIT_TAG}" \
        --label "forge.sh/built-by=forge-builder" \
        -t "${FULL_IMAGE}" \
        .

    ok "Docker image built: ${FULL_IMAGE}"
}

# ── Push to registry ───────────────────────────────────────
push_image() {
    log "Pushing image to registry..."

    if [ -n "${FORGE_REGISTRY_USERNAME:-}" ] && [ -n "${FORGE_REGISTRY_PASSWORD:-}" ]; then
        echo "${FORGE_REGISTRY_PASSWORD}" | docker login \
            "${REGISTRY}" \
            -u "${FORGE_REGISTRY_USERNAME}" \
            --password-stdin
    fi

    docker push "${FULL_IMAGE}"

    # Push "latest" tag for non-production builds
    if [ "${IMAGE_TAG}" != "latest" ] && [ "${IMAGE_TAG}" != "$(git rev-parse HEAD)" ]; then
        docker tag "${FULL_IMAGE}" "${REGISTRY}/${IMAGE_NAME}:latest"
        docker push "${REGISTRY}/${IMAGE_NAME}:latest"
    fi

    ok "Image pushed: ${FULL_IMAGE}"
}

# ── Main ────────────────────────────────────────────────────
main() {
    echo ""
    echo "╔═══════════════════════════════════════════╗"
    echo "║         Forge Image Builder               ║"
    echo "╚═══════════════════════════════════════════╝"
    echo ""

    pre_checks
    build_app
    build_image
    push_image

    echo ""
    ok "Build complete: ${FULL_IMAGE}"
    echo "Image: ${FULL_IMAGE}"
}

main "$@"
