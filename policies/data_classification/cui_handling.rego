package forge.data_classification.cui_handling

import future.keywords.in

# CUI (Controlled Unclassified Information) handling rules
# Based on NIST SP 800-171 and DoD CUI guidelines

# CUI data must be encrypted at rest
deny[msg] {
    resource := input.resource
    resource.classification == "CUI"
    not resource.encrypted_at_rest
    msg := sprintf("CUI data in resource %q must be encrypted at rest", [resource.name])
}

# CUI data must be encrypted in transit
deny[msg] {
    resource := input.resource
    resource.classification == "CUI"
    resource.transport_encryption != "TLS 1.2+"
    resource.transport_encryption != "TLS 1.3"
    msg := sprintf("CUI data in resource %q requires TLS 1.2+ for transport encryption", [resource.name])
}

# CUI data access must be logged
deny[msg] {
    resource := input.resource
    resource.classification == "CUI"
    not resource.audit_logging_enabled
    msg := sprintf("CUI data access to resource %q must be logged", [resource.name])
}

# CUI data must be stored in US-only regions (NIST SP 800-171)
deny[msg] {
    resource := input.resource
    resource.classification == "CUI"
    not startswith(resource.region, "us-")
    msg := sprintf("CUI data in resource %q must be stored in a US region (got %q)", [resource.name, resource.region])
}

# CUI data requires access control list with need-to-know basis
deny[msg] {
    resource := input.resource
    resource.classification == "CUI"
    not resource.acl_enforced
    msg := sprintf("CUI data in resource %q requires ACL enforcement (need-to-know)", [resource.name])
}

# CUI retention: maximum 5 years unless legal hold
deny[msg] {
    resource := input.resource
    resource.classification == "CUI"
    resource.retention_days > 1825  # 5 years
    not resource.legal_hold
    msg := sprintf("CUI data in resource %q exceeds maximum retention of 5 years", [resource.name])
}

# CUI data must be labeled with classification marking
deny[msg] {
    resource := input.resource
    resource.classification == "CUI"
    not resource.labeled
    msg := sprintf("CUI resource %q must have classification marking label", [resource.name])
}

# CUI data export requires approval
deny[msg] {
    input.action == "export"
    input.resource_classification == "CUI"
    not input.export_approved
    msg := "CUI data export requires explicit approval"
}

# CUI data export must use approved transfer methods
deny[msg] {
    input.action == "export"
    input.resource_classification == "CUI"
    input.transfer_method != "sftp"
    input.transfer_method != "https"
    input.transfer_method != "direct-connect"
    msg := sprintf("CUI data export uses unauthorized transfer method %q", [input.transfer_method])
}

# CUI data must be destroyed within 30 days of end of retention
deny[msg] {
    resource := input.resource
    resource.classification == "CUI"
    resource.retention_end
    days_since_end := (time.now_ns() - resource.retention_end) / 86400000000000
    days_since_end > 30
    not resource.destroyed
    msg := sprintf("CUI data in resource %q exceeds 30-day destruction window after retention end", [resource.name])
}

# Allow CUI handling for compliant resources
allow[msg] {
    resource := input.resource
    resource.classification == "CUI"
    resource.encrypted_at_rest
    resource.transport_encryption == "TLS 1.3"
    resource.audit_logging_enabled
    resource.acl_enforced
    resource.labeled
    msg := sprintf("Resource %q meets all CUI handling requirements", [resource.name])
}
