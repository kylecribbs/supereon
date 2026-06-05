package forge.data_classification.cui_handling

# Test: CUI resource with encryption at rest passes
test_cui_encrypted_at_rest {
    deny_count := count(deny with input.resource as {
        "name": "cui-db",
        "classification": "CUI",
        "encrypted_at_rest": true,
        "transport_encryption": "TLS 1.3",
        "audit_logging_enabled": true,
        "region": "us-east-1",
        "acl_enforced": true,
        "labeled": true,
        "retention_days": 365,
    })
    deny_count == 0
}

# Test: CUI resource without encryption at rest is denied
test_cui_not_encrypted_at_rest {
    deny_count := count(deny with input.resource as {
        "name": "cui-db",
        "classification": "CUI",
        "encrypted_at_rest": false,
        "transport_encryption": "TLS 1.3",
    })
    deny_count > 0
}

# Test: CUI resource without audit logging is denied
test_cui_no_audit_logging {
    deny_count := count(deny with input.resource as {
        "name": "cui-db",
        "classification": "CUI",
        "encrypted_at_rest": true,
        "transport_encryption": "TLS 1.3",
        "audit_logging_enabled": false,
        "region": "us-east-1",
        "acl_enforced": true,
        "labeled": true,
        "retention_days": 365,
    })
    deny_count > 0
}

# Test: CUI resource in non-US region is denied
test_cui_non_us_region {
    deny_count := count(deny with input.resource as {
        "name": "cui-db",
        "classification": "CUI",
        "encrypted_at_rest": true,
        "transport_encryption": "TLS 1.3",
        "audit_logging_enabled": true,
        "region": "eu-west-1",
        "acl_enforced": true,
        "labeled": true,
        "retention_days": 365,
    })
    deny_count > 0
}

# Test: CUI export without approval is denied
test_cui_export_requires_approval {
    deny_count := count(deny with input as {
        "action": "export",
        "resource_classification": "CUI",
        "transfer_method": "sftp",
        "export_approved": false,
    })
    deny_count > 0
}

package forge.data_classification.encryption_required

# Test: Public data passes without encryption
test_public_data_no_encryption_needed {
    deny_count := count(deny with input.resource as {
        "name": "public-asset",
        "classification": "public",
        "encrypted_at_rest": false,
        "transport_encryption": "TLS 1.2",
    })
    deny_count == 0
}

# Test: Internal data requires encryption at rest
test_internal_data_requires_encryption {
    deny_count := count(deny with input.resource as {
        "name": "internal-doc",
        "classification": "internal",
        "encrypted_at_rest": false,
        "transport_encryption": "TLS 1.2",
    })
    deny_count > 0
}

# Test: Confidential data with proper encryption passes
test_confidential_data_meets_standards {
    deny_count := count(deny with input.resource as {
        "name": "confidential-db",
        "classification": "confidential",
        "encrypted_at_rest": true,
        "transport_encryption": "TLS 1.3",
        "encryption_key_length": 256,
        "key_management": "kms",
        "last_key_rotation": 0,
    })
    deny_count == 0
}

# Test: Insufficient key length is denied
test_insufficient_key_length {
    deny_count := count(deny with input.resource as {
        "name": "weak-key",
        "classification": "confidential",
        "encrypted_at_rest": true,
        "transport_encryption": "TLS 1.3",
        "encryption_key_length": 128,
        "key_management": "kms",
    })
    deny_count > 0
}

# Test: Non-KMS key management is denied for non-public data
test_non_kms_key_management {
    deny_count := count(deny with input.resource as {
        "name": "app-managed-keys",
        "classification": "internal",
        "encrypted_at_rest": true,
        "transport_encryption": "TLS 1.2",
        "encryption_key_length": 256,
        "key_management": "application",
    })
    deny_count > 0
}
