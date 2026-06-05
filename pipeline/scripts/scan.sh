#!/bin/bash
# ============================================================
# scan.sh — Forge image vulnerability scanner
# Runs Trivy, Grype, and generates SBOM with Syft.
# Usage: ./scan.sh <image> [severity]
# Example: ./scan.sh harbor.forge.sh/platform/app:abc1234 CRITICAL,HIGH
# ============================================================

set -euo pipefail

# ── Args ────────────────────────────────────────────────────
IMAGE="${1:?Usage: scan.sh <image> [severity]}"
SEVERITY="${2:-CRITICAL,HIGH}"

# ── Colors ──────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

log()   { echo -e "${CYAN}[scan]${NC} $1"; }
ok()    { echo -e "${GREEN}[scan]${NC} $1"; }
warn()  { echo -e "${YELLOW}[scan]${NC} $1"; }
err()   { echo -e "${RED}[scan]${NC} $1"; }

# ── Check prerequisites ────────────────────────────────────
check_prereqs() {
    local missing=0
    for cmd in trivy grype syft jq; do
        if ! command -v "$cmd" &>/dev/null; then
            err "Required tool not found: ${cmd}"
            missing=$((missing + 1))
        fi
    done

    if [ "$missing" -gt 0 ]; then
        err "Install missing tools and try again."
        err "  trivy: https://trivy.dev"
        err "  grype: https://github.com/anchore/grype"
        err "  syft:  https://github.com/anchore/syft"
        exit 1
    fi
}

# ── Trivy scan ─────────────────────────────────────────────
trivy_scan() {
    log "Running Trivy scan (severity: ${SEVERITY})..."

    trivy image \
        --severity "${SEVERITY}" \
        --format json \
        --output trivy-report.json \
        "${IMAGE}" || true

    # Also output a table for human readability
    trivy image \
        --severity "${SEVERITY}" \
        --format table \
        "${IMAGE}" || true

    # Count vulnerabilities by severity
    if [ -f trivy-report.json ]; then
        echo ""
        for severity in CRITICAL HIGH MEDIUM LOW UNKNOWN; do
            count=$(jq "[.Results[]?.Vulnerabilities[]? | select(.Severity == \"${severity}\")] | length" \
                trivy-report.json 2>/dev/null || echo 0)
            if [ "$count" -gt 0 ]; then
                warn "  ${severity}: ${count}"
            fi
        done
    fi

    ok "Trivy scan complete"
}

# ── Grype scan ─────────────────────────────────────────────
grype_scan() {
    log "Running Grype scan..."

    grype "${IMAGE}" -o json > grype-report.json || true
    grype "${IMAGE}" -o table || true

    # Count vulnerabilities
    if [ -f grype-report.json ]; then
        total=$(jq '.matches | length' grype-report.json 2>/dev/null || echo 0)
        warn "  Total matches: ${total}"
    fi

    ok "Grype scan complete"
}

# ── SBOM generation ────────────────────────────────────────
generate_sbom() {
    log "Generating SBOM (CycloneDX format)..."

    syft "${IMAGE}" -o cyclonedx-json > sbom.json

    if [ -f sbom.json ]; then
        component_count=$(jq '.components | length' sbom.json 2>/dev/null || echo 0)
        ok "SBOM generated with ${component_count} components"
    fi

    ok "SBOM generation complete"
}

# ── Check results ──────────────────────────────────────────
check_results() {
    local fail_on="${FORGE_SCAN_FAIL_ON:-CRITICAL,HIGH}"
    local should_fail=0

    log "Checking results against policy (fail on: ${fail_on})..."

    if [ ! -f trivy-report.json ]; then
        warn "No Trivy report found — skipping policy check"
        return
    fi

    IFS=',' read -ra severities <<< "${fail_on}"
    for sev in "${severities[@]}"; do
        count=$(jq "[.Results[]?.Vulnerabilities[]? | select(.Severity == \"${sev}\")] | length" \
            trivy-report.json 2>/dev/null || echo 0)
        if [ "$count" -gt 0 ]; then
            err "  ${sev}: ${count} vulnerabilities found (policy violation)"
            should_fail=1
        fi
    done

    if [ "$should_fail" -eq 1 ]; then
        err "Security scan policy violated — failing"
        exit 1
    fi

    ok "All scan results within policy thresholds"
}

# ── Cleanup ─────────────────────────────────────────────────
cleanup() {
    # Keep reports for CI — cleanup is optional
    log "Scan reports saved:"
    [ -f trivy-report.json ] && echo "  - trivy-report.json"
    [ -f grype-report.json ] && echo "  - grype-report.json"
    [ -f sbom.json ] && echo "  - sbom.json"
}

# ── Main ────────────────────────────────────────────────────
main() {
    echo ""
    echo "╔═══════════════════════════════════════════╗"
    echo "║       Forge Image Security Scanner        ║"
    echo "╚═══════════════════════════════════════════╝"
    echo ""
    echo "Image:    ${IMAGE}"
    echo "Severity: ${SEVERITY}"
    echo ""

    check_prereqs
    trivy_scan
    grype_scan
    generate_sbom
    check_results
    cleanup

    echo ""
    ok "Scan complete for ${IMAGE}"
}

main "$@"
