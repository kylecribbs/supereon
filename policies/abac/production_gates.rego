package forge.abac.production_gates

import future.keywords.in

# Production requires at least 2 reviewers
deny[msg] {
    input.action == "deploy"
    input.environment == "production"
    review_count := count(input.reviews)
    review_count < 2
    msg := sprintf("Production deployment requires at least 2 reviews (got %v)", [review_count])
}

# At least one reviewer must be from a different team
deny[msg] {
    input.action == "deploy"
    input.environment == "production"
    all_same_team := {true | r := input.reviews[_]; r.team == input.claims.department}
    count(all_same_team) == count(input.reviews)
    msg := "Production deployment requires at least one reviewer from a different team"
}

# No self-approval for production
deny[msg] {
    input.action == "deploy"
    input.environment == "production"
    reviewer := input.reviews[_]
    reviewer.user == input.claims.user
    msg := sprintf("User %q cannot self-approve production deployments", [input.claims.user])
}

# Production deployments require a change ticket reference
deny[msg] {
    input.action == "deploy"
    input.environment == "production"
    not input.change_ticket
    msg := "Production deployment requires a change ticket reference (e.g., JIRA, ServiceNow)"
}

deny[msg] {
    input.action == "deploy"
    input.environment == "production"
    change_ticket := input.change_ticket
    not startswith(change_ticket, "SEC-")
    not startswith(change_ticket, "CHG-")
    not startswith(change_ticket, "OPS-")
    msg := sprintf("Change ticket %q does not match required prefix (SEC-, CHG-, OPS-)", [change_ticket])
}

# Production deployments require a rollback plan
deny[msg] {
    input.action == "deploy"
    input.environment == "production"
    not input.rollback_plan
    msg := "Production deployment requires a rollback plan"
}

# Production deployments require a health check validation
deny[msg] {
    input.action == "deploy"
    input.environment == "production"
    input.health_check_result != "pass"
    msg := sprintf("Health check validation required for production deployment (got: %v)", [input.health_check_result])
}

# Production deployments require a recent security scan (within 24h)
deny[msg] {
    input.action == "deploy"
    input.environment == "production"
    scan_age := time.now_ns() - input.last_scan_timestamp
    scan_age > 86400000000000  # 24 hours in nanoseconds
    msg := sprintf("Last security scan is too old (age: %v hours) — must be within 24 hours", [scan_age / 3600000000000])
}

# Production deployment window requires change advisory board approval for major changes
deny[msg] {
    input.action == "deploy"
    input.environment == "production"
    input.change_type == "major"
    not input.cab_approved
    msg := "Major changes to production require Change Advisory Board (CAB) approval"
}

# Allow standard changes with proper process
allow[msg] {
    input.action == "deploy"
    input.environment == "production"
    input.change_type == "standard"
    input.change_ticket
    count(input.reviews) >= 2
    input.health_check_result == "pass"
    input.rollback_plan
    msg := "Standard production deployment allowed with proper gates"
}
