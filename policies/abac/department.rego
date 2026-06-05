package forge.abac.department

import future.keywords.in

# Department-to-namespace mapping
department_namespaces := {
    "platform":    {"forge-dev", "forge-staging", "forge-production"},
    "engineering": {"forge-dev", "forge-staging"},
    "data-science": {"forge-dev", "forge-staging", "forge-production"},
    "security":    {"forge-dev", "forge-staging", "forge-production", "forge-security"},
    "compliance":  {"forge-production", "forge-security"},
    "audit":       {"forge-staging", "forge-production"},
}

# Block access to namespaces not associated with the user's department
deny[msg] {
    dept := input.claims.department
    namespace := input.namespace
    allowed := department_namespaces[dept]
    not allowed[_] == namespace
    msg := sprintf("Department %q does not have access to namespace %q", [dept, namespace])
}

# Ensure user has at least one department claim
deny[msg] {
    not input.claims.department
    msg := "User must have a department claim"
}

# Production namespace access requires department-specific approval
deny[msg] {
    dept := input.claims.department
    namespace := input.namespace
    endswith(namespace, "production")
    not input.claims.prod_access_approved
    msg := sprintf("Department %q requires explicit production access approval for namespace %q", [dept, namespace])
}

# Cross-department access requires security team override token
deny[msg] {
    user_dept := input.claims.department
    target_dept := input.resource_department
    user_dept != target_dept
    not input.claims.security_override
    msg := sprintf("Cross-department access from %q to %q requires security override token", [user_dept, target_dept])
}

# Platform team has full namespace access
allow[msg] {
    input.claims.department == "platform"
    msg := "Platform team has universal namespace access"
}

# Security team has read-only access to all namespaces
allow[msg] {
    input.claims.department == "security"
    input.action == "read"
    msg := "Security team has read-only access across all namespaces"
}

# Department members can access their own namespaces
allow[msg] {
    dept := input.claims.department
    namespace := input.namespace
    allowed := department_namespaces[dept]
    allowed[_] == namespace
    msg := sprintf("Department %q access to namespace %q allowed", [dept, namespace])
}
