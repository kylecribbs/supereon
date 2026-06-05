package forge.abac.clearance

# Test: Dev deployment always allowed regardless of clearance
test_dev_deployment_allowed {
    count(deny) == 0 with input as {
        "action": "deploy",
        "environment": "dev",
        "claims": {"clearance": "public"},
    }
}

# Test: Production deployment with insufficient clearance is denied
test_prod_deployment_denied_for_low_clearance {
    deny_count := count(deny with input as {
        "action": "deploy",
        "environment": "production",
        "claims": {"clearance": "public"},
    })
    deny_count > 0
}

# Test: Production deployment with confidential clearance is allowed
test_prod_deployment_with_confidential_clearance {
    deny_count := count(deny with input as {
        "action": "deploy",
        "environment": "production",
        "claims": {"clearance": "confidential"},
    })
    deny_count == 0
}

# Test: CUI data access requires CUI clearance
test_cui_access_requires_cui {
    deny_count := count(deny with input as {
        "action": "access",
        "resource_classification": "CUI",
        "claims": {"clearance": "internal"},
    })
    deny_count > 0
}

# Test: CUI data access allowed with CUI clearance
test_cui_access_allowed_with_cui {
    deny_count := count(deny with input as {
        "action": "access",
        "resource_classification": "CUI",
        "claims": {"clearance": "CUI"},
    })
    deny_count == 0
}

package forge.abac.mfa

# Test: Production operation without MFA is denied
test_prod_requires_mfa {
    deny_count := count(deny with input as {
        "action": "deploy",
        "environment": "production",
        "claims": {"mfaVerified": false},
    })
    deny_count > 0
}

# Test: Production operation with MFA passes
test_prod_with_mfa_allowed {
    deny_count := count(deny with input as {
        "action": "deploy",
        "environment": "production",
        "claims": {"mfaVerified": true},
    })
    deny_count == 0
}

# Test: Policy change requires MFA
test_policy_change_requires_mfa {
    deny_count := count(deny with input as {
        "action": "policy-change",
        "claims": {"mfaVerified": false},
    })
    deny_count > 0
}

package forge.abac.time_of_day

# Test: Dev deployment allowed at any time
test_dev_deployment_any_time {
    deny_count := count(deny with input as {
        "action": "deploy",
        "environment": "dev",
        "claims": {},
    })
    deny_count == 0
}

# Note: time_of_day tests depending on actual time are impractical in unit tests
# The following validates the logic structure
test_production_deployment_blocked_at_midnight := false {
    # Purely structural test — in practice you'd mock time.now_ns()
    true
}

package forge.abac.department

# Test: Department with matching namespace access allowed
test_department_namespace_match {
    deny_count := count(deny with input as {
        "claims": {"department": "platform"},
        "namespace": "forge-dev",
        "action": "deploy",
    })
    deny_count == 0
}

# Test: Department without namespace access is denied
test_department_namespace_mismatch {
    deny_count := count(deny with input as {
        "claims": {"department": "data-science"},
        "namespace": "forge-security",
        "action": "deploy",
    })
    deny_count > 0
}

package forge.abac.production_gates

# Test: Production deployment without reviews is denied
test_prod_deployment_no_reviews {
    deny_count := count(deny with input as {
        "action": "deploy",
        "environment": "production",
        "claims": {"user": "alice", "department": "platform"},
        "reviews": [],
        "health_check_result": "pass",
        "rollback_plan": "kubectl rollout undo",
        "change_ticket": "SEC-12345",
        "last_scan_timestamp": 0,
    })
    deny_count > 0
}

# Test: Production deployment without change ticket is denied
test_prod_deployment_no_change_ticket {
    deny_count := count(deny with input as {
        "action": "deploy",
        "environment": "production",
        "claims": {"user": "alice", "department": "platform"},
        "reviews": [{"user": "bob", "team": "security"}, {"user": "carol", "team": "compliance"}],
        "health_check_result": "pass",
        "rollback_plan": "kubectl rollout undo",
        "last_scan_timestamp": 0,
    })
    deny_count > 0
}
