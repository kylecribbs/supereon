package forge.admission.resource_limits

import future.keywords.in

# Default minimum resource limits per environment
env_defaults := {
    "dev":       {"cpu": "100m", "memory": "128Mi"},
    "staging":   {"cpu": "250m", "memory": "256Mi"},
    "production": {"cpu": "500m", "memory": "512Mi"},
}

# Deny containers without CPU limits
deny[msg] {
    container := input.review.object.spec.containers[_]
    not container.resources.limits["cpu"]
    msg := sprintf("Container %s must specify CPU limit", [container.name])
}

# Deny containers without memory limits
deny[msg] {
    container := input.review.object.spec.containers[_]
    not container.resources.limits["memory"]
    msg := sprintf("Container %s must specify memory limit", [container.name])
}

# Deny containers without CPU requests
deny[msg] {
    container := input.review.object.spec.containers[_]
    not container.resources.requests["cpu"]
    msg := sprintf("Container %s must specify CPU request", [container.name])
}

# Deny containers without memory requests
deny[msg] {
    container := input.review.object.spec.containers[_]
    not container.resources.requests["memory"]
    msg := sprintf("Container %s must specify memory request", [container.name])
}

# Deny containers with limits lower than environment minimums
deny[msg] {
    container := input.review.object.spec.containers[_]
    env := input.review.object.metadata.annotations["forge.sh/environment"]
    env_defaults[env]
    limit_cpu := container.resources.limits["cpu"]
    min_cpu := env_defaults[env].cpu
    resource_is_less_than(limit_cpu, min_cpu)
    msg := sprintf("Container %s CPU limit %v is below minimum %v for %v environment", [container.name, limit_cpu, min_cpu, env])
}

# Deny limits that exceed maximum thresholds (resource abuse prevention)
deny[msg] {
    container := input.review.object.spec.containers[_]
    cpu_limit := container.resources.limits["cpu"]
    numeric_value(cpu_limit) > 16
    msg := sprintf("Container %s CPU limit %v exceeds maximum allowed (16 cores)", [container.name, cpu_limit])
}

deny[msg] {
    container := input.review.object.spec.containers[_]
    mem_limit := container.resources.limits["memory"]
    numeric_value(mem_limit) > 64
    msg := sprintf("Container %s memory limit %v exceeds maximum allowed (64Gi)", [container.name, mem_limit])
}

# Helper: compare resource quantities (simplified — supports numeric Gi/Mi parsing)
numeric_value(quantity) = val {
    val := to_number(quantity)
}

numeric_value(quantity) = val {
    endswith(quantity, "Gi")
    num := trim_suffix(quantity, "Gi")
    val := to_number(num)
}

numeric_value(quantity) = val {
    endswith(quantity, "Mi")
    num := trim_suffix(quantity, "Mi")
    val := to_number(num) / 1024
}

resource_is_less_than(a, b) {
    numeric_value(a) < numeric_value(b)
}
