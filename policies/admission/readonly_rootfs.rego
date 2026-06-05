package forge.admission.readonly_rootfs

import future.keywords.in

# Require read-only root filesystem for all containers
deny[msg] {
    container := input.review.object.spec.containers[_]
    container.securityContext.readOnlyRootFilesystem != true
    msg := sprintf("Container %s must have readOnlyRootFilesystem set to true", [container.name])
}

# Require read-only root filesystem for init containers
deny[msg] {
    container := input.review.object.spec.initContainers[_]
    container.securityContext.readOnlyRootFilesystem != true
    msg := sprintf("Init container %s must have readOnlyRootFilesystem set to true", [container.name])
}

# Allow temporary writable directories via emptyDir volumes
# Containers that need to write must mount emptyDir volumes at known paths
allowed_writable_mounts := {"/tmp", "/var/run", "/var/tmp"}

violation[msg] {
    container := input.review.object.spec.containers[_]
    container.securityContext.readOnlyRootFilesystem == true
    volume := input.review.object.spec.volumes[_]
    volume.emptyDir != null
    # Volume mount check — ensure emptyDir is mounted at an allowed path
    mount := container.volumeMounts[_]
    mount.name == volume.name
    mount.mountPath != allowed_writable_mounts[_]
    msg := sprintf("Container %s mounts emptyDir %q at %q — only %v are allowed for writing", [container.name, volume.name, mount.mountPath, allowed_writable_mounts])
}

# Production-enforcement: require readOnlyRootFilesystem explicitly in production
deny[msg] {
    env := input.review.object.metadata.annotations["forge.sh/environment"]
    env == "production"
    container := input.review.object.spec.containers[_]
    not container.securityContext.readOnlyRootFilesystem
    msg := sprintf("Container %s must explicitly set readOnlyRootFilesystem in production", [container.name])
}

# Allow-list of containers that are exempted for operational reasons
allow[msg] {
    container := input.review.object.spec.containers[_]
    container.name == "vault-agent"
    msg := "Vault agent sidecar allowed writable filesystem"
}

allow[msg] {
    container := input.review.object.spec.containers[_]
    container.name == "envoy"
    msg := "Envoy sidecar allowed writable filesystem"
}
