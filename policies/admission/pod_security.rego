package forge.admission.pod_security

import future.keywords.in

# Deny pods that don't meet security standards
deny[msg] {
    container := input.review.object.spec.containers[_]
    not container.securityContext
    msg := sprintf("Container %s must have securityContext defined", [container.name])
}

deny[msg] {
    container := input.review.object.spec.containers[_]
    container.securityContext.runAsNonRoot != true
    msg := sprintf("Container %s must run as non-root", [container.name])
}

deny[msg] {
    container := input.review.object.spec.containers[_]
    container.securityContext.allowPrivilegeEscalation == true
    msg := sprintf("Container %s must not allow privilege escalation", [container.name])
}

deny[msg] {
    container := input.review.object.spec.containers[_]
    container.securityContext.readOnlyRootFilesystem != true
    msg := sprintf("Container %s must have read-only root filesystem", [container.name])
}

# Enforce pod security standards based on environment
deny[msg] {
    env := input.review.object.metadata.annotations["forge.sh/environment"]
    env == "production"
    container := input.review.object.spec.containers[_]
    not container.securityContext.capabilities
    msg := sprintf("Container %s must drop all capabilities in production", [container.name])
}

deny[msg] {
    env := input.review.object.metadata.annotations["forge.sh/environment"]
    env == "production"
    container := input.review.object.spec.containers[_]
    container.securityContext.seccompProfile.type != "RuntimeDefault"
    msg := sprintf("Container %s must use RuntimeDefault seccomp profile in production", [container.name])
}

deny[msg] {
    env := input.review.object.metadata.annotations["forge.sh/environment"]
    env == "production"
    container := input.review.object.spec.containers[_]
    not container.securityContext.runAsUser
    msg := sprintf("Container %s must specify runAsUser in production", [container.name])
}

# Allow-list for known safe configurations
allow[msg] {
    container := input.review.object.spec.containers[_]
    container.securityContext.runAsNonRoot == true
    container.securityContext.allowPrivilegeEscalation == false
    container.securityContext.readOnlyRootFilesystem == true
    msg := sprintf("Container %s passes all pod security checks", [container.name])
}
