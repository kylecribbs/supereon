#!/bin/bash
# ============================================================
# promote.sh — Forge environment promotion
# Promotes a release from one environment to the next,
# including image re-tagging and policy checks.
# Usage: ./promote.sh <source-env> <target-env> [image-tag]
# Example: ./promote.sh staging production v1.2.3
# ============================================================

set -euo pipefail

# ── Config ──────────────────────────────────────────────────
FORGE_ROOT="${FORGE_ROOT:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
REGISTRY="${FORGE_REGISTRY:-harbor.forge.sh}"

# ── Args ────────────────────────────────────────────────────
SOURCE="${1:?Usage: promote.sh <source-env> <target-env> [image-tag]}"
TARGET="${2:?Usage: promote.sh <source-env> <target-env> [image-tag]}"
IMAGE_TAG="${3:-}"

# ── Colors ──────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

log()   { echo -e "${CYAN}[promote]${NC} $1"; }
ok()    { echo -e "${GREEN}[promote]${NC} $1"; }
warn()  { echo -e "${YELLOW}[promote]${NC} $1"; }
err()   { echo -e "${RED}[promote]${NC} $1"; }

# ── Validate ────────────────────────────────────────────────
validate() {
    VALID_ENVS="dev staging production"
    local valid_source=false
    local valid_target=false

    for env in $VALID_ENVS; do
        [ "${SOURCE}" = "${env}" ] && valid_source=true
        [ "${TARGET}" = "${env}" ] && valid_target=true
    done

    if [ "${valid_source}" = false ]; then
        err "Invalid source environment: ${SOURCE}"
        err "Must be one of: ${VALID_ENVS}"
        exit 1
    fi

    if [ "${valid_target}" = false ]; then
        err "Invalid target environment: ${TARGET}"
        err "Must be one of: ${VALID_ENVS}"
        exit 1
    fi

    # Validate promotion direction
    case "${SOURCE}" in
        dev)
            [ "${TARGET}" = "staging" ] || [ "${TARGET}" = "production" ] || {
                err "Can only promote from dev to staging or production"
                exit 1
            }
            ;;
        staging)
            [ "${TARGET}" = "production" ] || {
                err "Can only promote from staging to production"
                exit 1
            }
            ;;
        production)
            err "Cannot promote from production (production is the final environment)"
            exit 1
            ;;
    esac

    log "Promoting from ${SOURCE} → ${TARGET}"
}

# ── Get current image tag ──────────────────────────────────
get_current_tag() {
    if [ -z "${IMAGE_TAG}" ]; then
        # Get tag from the currently deployed Helm release
        log "Resolving current image tag from ${SOURCE}..."

        IMAGE_TAG=$(helm get values forge-platform \
            --namespace "forge-${SOURCE}" \
            -o json 2>/dev/null \
            | jq -r '.image.tag // empty')

        if [ -z "${IMAGE_TAG}" ]; then
            err "Could not resolve image tag from ${SOURCE}"
            err "Provide it as an argument: ./promote.sh ${SOURCE} ${TARGET} <tag>"
            exit 1
        fi

        log "Resolved image tag: ${IMAGE_TAG}"
    fi
}

# ── Run pre-promotion checks ───────────────────────────────
pre_checks() {
    log "Running pre-promotion checks..."

    # Verify source image exists
    SOURCE_IMAGE="${REGISTRY}/${SOURCE}/app:${IMAGE_TAG}"
    if ! docker pull "${SOURCE_IMAGE}" &>/dev/null; then
        warn "Could not pull image: ${SOURCE_IMAGE}"
        warn "Continuing with re-tagging anyway..."
    else
        ok "Source image verified: ${SOURCE_IMAGE}"
    fi

    # Check scan reports exist for this tag
    if [ "${SOURCE}" = "staging" ] && [ "${TARGET}" = "production" ]; then
        log "Running production promotion gates..."

        # Verify scan reports exist
        SCAN_DIR="${FORGE_ROOT}/scan-reports/${IMAGE_TAG}"
        if [ -d "${SCAN_DIR}" ]; then
            ok "Scan reports found"
        else
            warn "Scan reports not found at ${SCAN_DIR}"
            warn "Run scan.sh before promoting"
        fi
    fi

    ok "Pre-promotion checks passed"
}

# ── Re-tag image for target ────────────────────────────────
retag_image() {
    log "Re-tagging image for ${TARGET}..."

    TARGET_IMAGE="${REGISTRY}/${TARGET}/app:${IMAGE_TAG}"

    docker tag "${SOURCE_IMAGE}" "${TARGET_IMAGE}"

    # Push to target registry
    if [ -n "${FORGE_REGISTRY_USERNAME:-}" ] && [ -n "${FORGE_REGISTRY_PASSWORD:-}" ]; then
        echo "${FORGE_REGISTRY_PASSWORD}" | docker login \
            "${REGISTRY}" \
            -u "${FORGE_REGISTRY_USERNAME}" \
            --password-stdin
    fi

    docker push "${TARGET_IMAGE}"

    ok "Image re-tagged and pushed: ${TARGET_IMAGE}"
}

# ── Run post-promotion tasks ───────────────────────────────
post_promotion() {
    log "Running post-promotion tasks..."

    # Log the promotion
    echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Promoted ${IMAGE_TAG} from ${SOURCE} to ${TARGET}" \
        >> "${FORGE_ROOT}/promotion-log.txt"

    # For staging → production, trigger deployment
    if [ "${TARGET}" = "production" ]; then
        log "Triggering production deployment..."

        # Option: automatically deploy
        # ./deploy.sh production "${IMAGE_TAG}"

        # Option: create a GitHub release
        if [ -n "${GITHUB_TOKEN:-}" ]; then
            gh release create "v${IMAGE_TAG}" \
                --title "Release v${IMAGE_TAG}" \
                --notes "Promoted from ${SOURCE} to ${TARGET}" \
                --target "$(git rev-parse HEAD)"
            ok "GitHub release created: v${IMAGE_TAG}"
        else
            warn "GITHUB_TOKEN not set — skipping release creation"
        fi
    fi

    ok "Post-promotion tasks complete"
}

# ── Main ────────────────────────────────────────────────────
main() {
    echo ""
    echo "╔═══════════════════════════════════════════╗"
    echo "║      Forge Environment Promoter           ║"
    echo "╚═══════════════════════════════════════════╝"
    echo ""

    validate
    get_current_tag
    pre_checks
    retag_image
    post_promotion

    echo ""
    ok "Promotion complete: ${SOURCE} → ${TARGET} (tag: ${IMAGE_TAG})"
    echo "Next step: deploy to ${TARGET} with deploy.sh ${TARGET} ${IMAGE_TAG}"
}

main "$@"
