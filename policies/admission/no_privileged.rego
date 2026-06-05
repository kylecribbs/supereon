package forge.admission.no_privileged

import future.keywords.in

# Block privileged containers
deny[msg] {
    container := input.review.object.spec.containers[_]
    container.securityContext.privileged == true
    msg := sprintf("Container %s is privileged — privilege escalation is blocked", [container.name])
}

# Block privileged init containers
deny[msg] {
    container := input.review.object.spec.initContainers[_]
    container.securityContext.privileged == true
    msg := sprintf("Init container %s is privileged — privilege escalation is blocked", [container.name])
}

# Block privileged ephemeral containers
deny[msg] {
    container := input.review.object.spec.ephemeralContainers[_]
    container.securityContext.privileged == true
    msg := sprintf("Ephemeral container %s is privileged — privilege escalation is blocked", [container.name])
}

# Block pods that request host-level access (also escalates privilege)
deny[msg] {
    input.review.object.spec.hostNetwork == true
    msg := "Host network access is not allowed"
}

deny[msg] {
    input.review.object.spec.hostPID == true
    msg := "Host PID access is not allowed"
}

deny[msg] {
    input.review.object.spec.hostIPC == true
    msg := "Host IPC access is not allowed"
}

# Block containers with dangerous capability additions
deny[msg] {
    container := input.review.object.spec.containers[_]
    caps := container.securityContext.capabilities.add[_]
    caps == "SYS_ADMIN"
    msg := sprintf("Container %s has dangerous capability: SYS_ADMIN", [container.name])
}

deny[msg] {
    container := input.review.object.spec.containers[_]
    caps := container.securityContext.capabilities.add[_]
    caps == "NET_ADMIN"
    msg := sprintf("Container %s has dangerous capability: NET_ADMIN", [container.name])
}

deny[msg] {
    container := input.review.object.spec.containers[_]
    caps := container.securityContext.capabilities.add[_]
    caps == "SYS_PTRACE"
    msg := sprintf("Container %s has dangerous capability: SYS_PTRACE", [container.name])
}

# Block pods with service account token automount disabled (security concern)
deny[msg] {
    input.review.object.spec.automountServiceAccountToken == true
    msg := "Pods must not automount service account tokens by default"
}

# Exception: allow-list for known infrastructure containers
allow[msg] {
    container := input.review.object.spec.containers[_]
    container.name == "istio-proxy"
    msg := "Istio proxy sidecar allowed privileged access"
}

allow[msg] {
    container := input.review.object.spec.containers[_]
    container.name == "linkerd-proxy"
    msg := "Linkerd proxy sidecar allowed privileged access"
}
