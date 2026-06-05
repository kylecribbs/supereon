package forge.abac.mfa

import future.keywords.in

# Production operations require MFA
deny[msg] {
    input.environment == "production"
    input.claims.mfaVerified != true
    msg := "Production operations require MFA-verified identity"
}

# Policy changes require MFA regardless of environment
deny[msg] {
    input.action == "policy-change"
    input.claims.mfaVerified != true
    msg := "Policy changes require MFA-verified identity"
}

# Secret management requires MFA
deny[msg] {
    input.action == "read-secret"
    input.claims.mfaVerified != true
    msg := "Secret read operations require MFA-verified identity"
}

deny[msg] {
    input.action == "write-secret"
    input.claims.mfaVerified != true
    msg := "Secret write operations require MFA-verified identity"
}

# User management (add/remove/modify) requires MFA
deny[msg] {
    input.action == "user-management"
    input.claims.mfaVerified != true
    msg := "User management operations require MFA-verified identity"
}

# Data export operations require MFA
deny[msg] {
    input.action == "export-data"
    input.claims.mfaVerified != true
    msg := "Data export operations require MFA-verified identity"
}

# Infrastructure configuration changes require MFA
deny[msg] {
    input.action == "infra-change"
    input.claims.mfaVerified != true
    msg := "Infrastructure changes require MFA-verified identity"
}

# MFA verification must be recent (within the last hour)
deny[msg] {
    input.claims.mfaVerified == true
    input.claims.mfa_verified_at
    mfa_age := time.now_ns() - input.claims.mfa_verified_at
    mfa_age > 3600000000000  # 1 hour in nanoseconds
    msg := "MFA verification has expired — please re-authenticate"
}

# Read-only operations in dev/staging do NOT require MFA
allow[msg] {
    input.action == "read"
    input.environment != "production"
    msg := "Read-only operations in non-production environments do not require MFA"
}

allow[msg] {
    input.claims.mfaVerified == true
    msg := "MFA verified identity confirmed"
}
