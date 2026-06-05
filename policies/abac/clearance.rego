package forge.abac.clearance

import future.keywords.in

clearance_levels := {"public": 0, "internal": 1, "confidential": 2, "CUI": 3, "classified": 4}

# Production requires confidential or higher
deny[msg] {
    input.action == "deploy"
    input.environment == "production"
    user_clearance := input.claims.clearance
    clearance_levels[user_clearance] < clearance_levels["confidential"]
    msg := sprintf("Insufficient clearance (%v) for production deployment (requires confidential)", [user_clearance])
}

# CUI data access requires CUI clearance
deny[msg] {
    input.action == "access"
    input.resource_classification == "CUI"
    user_clearance := input.claims.clearance
    clearance_levels[user_clearance] < clearance_levels["CUI"]
    msg := sprintf("Insufficient clearance (%v) for CUI data access", [user_clearance])
}

# Classified data access requires classified clearance
deny[msg] {
    input.action == "access"
    input.resource_classification == "classified"
    user_clearance := input.claims.clearance
    clearance_levels[user_clearance] < clearance_levels["classified"]
    msg := sprintf("Insufficient clearance (%v) for classified data access", [user_clearance])
}

# Secret management access requires confidential or higher
deny[msg] {
    input.action == "read-secret"
    user_clearance := input.claims.clearance
    clearance_levels[user_clearance] < clearance_levels["confidential"]
    msg := sprintf("Insufficient clearance (%v) for secret access (requires confidential)", [user_clearance])
}

# Audit log access requires internal or higher
deny[msg] {
    input.action == "read-audit"
    user_clearance := input.claims.clearance
    clearance_levels[user_clearance] < clearance_levels["internal"]
    msg := sprintf("Insufficient clearance (%v) for audit log access (requires internal)", [user_clearance])
}

# Clearance elevation requires MFA + manager approval token
deny[msg] {
    input.action == "elevate-clearance"
    input.claims.mfaVerified != true
    msg := "Clearance elevation requires MFA verification"
}

deny[msg] {
    input.action == "elevate-clearance"
    not input.claims.manager_approval_token
    msg := "Clearance elevation requires manager approval token"
}

# Dev deployments always allowed
allow[msg] {
    input.action == "deploy"
    input.environment == "dev"
    msg := "Dev deployments always allowed"
}

# Staging deployment allowed with internal clearance or higher
allow[msg] {
    input.action == "deploy"
    input.environment == "staging"
    clearance_levels[input.claims.clearance] >= clearance_levels["internal"]
    msg := "Staging deployment allowed"
}

# Allow read access to public resources
allow[msg] {
    input.action == "access"
    input.resource_classification == "public"
    msg := "Public resource access always allowed"
}
