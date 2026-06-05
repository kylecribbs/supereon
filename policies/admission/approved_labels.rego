package forge.admission.approved_labels

import future.keywords.in

# Required forge.sh labels
required_labels := {
    "forge.sh/environment": {"dev", "staging", "production"},
    "forge.sh/component": {},
    "forge.sh/team": {},
    "forge.sh/tier": {"frontend", "backend", "data", "ai-model", "infrastructure"},
}

# Optional but recommended labels
optional_labels := {
    "forge.sh/managed-by": {},
    "forge.sh/cost-center": {},
    "forge.sh/owner": {},
    "forge.sh/criticality": {"low", "medium", "high", "critical"},
}

# Deny pods missing required labels
deny[msg] {
    label_key := required_labels[_]
    not input.review.object.metadata.labels[label_key]
    msg := sprintf("Pod is missing required label %q", [label_key])
}

# Deny pods with invalid values for constrained labels
deny[msg] {
    label_key := "forge.sh/environment"
    val := input.review.object.metadata.labels[label_key]
    allowed := required_labels[label_key]
    not val == allowed[_]
    msg := sprintf("Label %q has invalid value %q — must be one of: %v", [label_key, val, allowed])
}

deny[msg] {
    label_key := "forge.sh/tier"
    val := input.review.object.metadata.labels[label_key]
    allowed := required_labels[label_key]
    not val == allowed[_]
    msg := sprintf("Label %q has invalid value %q — must be one of: %v", [label_key, val, allowed])
}

deny[msg] {
    label_key := "forge.sh/criticality"
    val := input.review.object.metadata.annotations[label_key]
    allowed := optional_labels[label_key]
    # Only validate if the annotation exists
    val
    not val == allowed[_]
    msg := sprintf("Annotation %q has invalid value %q — must be one of: %v", [label_key, val, allowed])
}

# Enforce naming convention: pods must be prefixed with component name
deny[msg] {
    component := input.review.object.metadata.labels["forge.sh/component"]
    name := input.review.object.metadata.name
    not startswith(name, component)
    msg := sprintf("Pod name %q must be prefixed with component label value %q", [name, component])
}

# Deny pods without forge.sh namespace annotation matching actual namespace
deny[msg] {
    expected_ns := input.review.object.metadata.annotations["forge.sh/environment"]
    actual_ns := input.review.object.metadata.namespace
    not endswith(actual_ns, expected_ns)
    msg := sprintf("Pod namespace %q must end with environment %q", [actual_ns, expected_ns])
}

# Allow if all required labels present with valid values
allow[msg] {
    label_key := required_labels[_]
    input.review.object.metadata.labels[label_key]
    msg := "All required forge.sh labels are present"
}
