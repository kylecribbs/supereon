package forge.data_classification.encryption_required

import future.keywords.in

# Minimum encryption standards by classification level
encryption_standards := {
    "public":       {"at_rest": false, "transit": "TLS 1.2+", "key_length": 0},
    "internal":     {"at_rest": true,  "transit": "TLS 1.2+", "key_length": 256},
    "confidential": {"at_rest": true,  "transit": "TLS 1.3",  "key_length": 256},
    "CUI":          {"at_rest": true,  "transit": "TLS 1.3",  "key_length": 256},
    "classified":   {"at_rest": true,  "transit": "TLS 1.3",  "key_length": 512},
}

# All data classified above "public" must be encrypted at rest
deny[msg] {
    resource := input.resource
    classification := resource.classification
    classification != "public"
    not resource.encrypted_at_rest
    msg := sprintf("%v data in resource %q must be encrypted at rest", [classification, resource.name])
}

# All data must be encrypted in transit with minimum TLS version
deny[msg] {
    resource := input.resource
    classification := resource.classification
    standard := encryption_standards[classification]
    not meets_transit_standard(resource.transport_encryption, standard.transit)
    msg := sprintf("%v data in resource %q requires transport encryption: %v (got %q)", [classification, resource.name, standard.transit, resource.transport_encryption])
}

# Encryption key length must meet minimum
deny[msg] {
    resource := input.resource
    classification := resource.classification
    standard := encryption_standards[classification]
    classification != "public"
    resource.encryption_key_length < standard.key_length
    msg := sprintf("%v data in resource %q requires minimum key length of %v bits (got %v)", [classification, resource.name, standard.key_length, resource.encryption_key_length])
}

# Encryption keys must be managed by a KMS (not application-managed)
deny[msg] {
    resource := input.resource
    classification := resource.classification
    classification != "public"
    resource.key_management != "kms"
    msg := sprintf("%v data encryption keys in resource %q must be managed by a KMS", [classification, resource.name])
}

# Encryption keys must be rotated at least every 90 days
deny[msg] {
    resource := input.resource
    classification := resource.classification
    classification != "public"
    resource.last_key_rotation
    days_since_rotation := (time.now_ns() - resource.last_key_rotation) / 86400000000000
    days_since_rotation > 90
    msg := sprintf("Encryption keys for %q have not been rotated in %v days (max 90)", [resource.name, days_since_rotation])
}

# Secrets and API keys must use AEAD or better encryption
deny[msg] {
    resource := input.resource
    resource.type == "secret"
    resource.encryption_algorithm != "AES-256-GCM"
    resource.encryption_algorithm != "ChaCha20-Poly1305"
    msg := sprintf("Secret %q must use AEAD encryption (AES-256-GCM or ChaCha20-Poly1305), got %q", [resource.name, resource.encryption_algorithm])
}

# Database fields containing PII must be encrypted at column level
deny[msg] {
    resource := input.resource
    resource.type == "database"
    resource.contains_pii == true
    not resource.column_encryption
    msg := sprintf("Database %q contains PII and requires column-level encryption", [resource.name])
}

# Allow if encryption meets standards
allow[msg] {
    resource := input.resource
    classification := resource.classification
    standard := encryption_standards[classification]

    # Public data: no encryption required
    classification == "public"
    msg := sprintf("Public data in resource %q does not require encryption", [resource.name])
}

# Allow non-public data meeting all encryption requirements
allow[msg] {
    resource := input.resource
    classification := resource.classification
    standard := encryption_standards[classification]

    resource.encrypted_at_rest == true
    meets_transit_standard(resource.transport_encryption, standard.transit)
    resource.encryption_key_length >= standard.key_length
    resource.key_management == "kms"
    msg := sprintf("Resource %q meets all encryption requirements for %v", [resource.name, classification])
}

# Helper: check if transport encryption meets minimum standard
meets_transit_standard(actual, required) {
    actual == required
}

meets_transit_standard(actual, required) {
    required == "TLS 1.2+"
    actual == "TLS 1.2"
    actual == "TLS 1.3"
}
