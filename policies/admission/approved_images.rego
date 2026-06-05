package forge.admission.approved_images

import future.keywords.in

# Approved image registries
# Production must only pull from the private Harbor registry
approved_registries_production := {
    "harbor.forge.sh",
    "harbor.forge.sh/library",
    "harbor.forge.sh/platform",
}

# Non-production environments have broader allowances
approved_registries_nonprod := {
    "harbor.forge.sh",
    "harbor.forge.sh/library",
    "harbor.forge.sh/platform",
    "docker.io/library",
    "docker.io/bitnami",
    "ghcr.io",
    "registry.k8s.io",
}

# Block any image not from an approved registry
deny[msg] {
    container := input.review.object.spec.containers[_]
    image := container.image
    env := input.review.object.metadata.annotations["forge.sh/environment"]

    # Determine allowed registries based on environment
    registries := approved_registries_production if env == "production"
    registries := approved_registries_nonprod if env != "production"

    not registry_is_approved(image, registries)

    msg := sprintf("Container %s uses image %q which is not from an approved registry", [container.name, image])
}

# Block images tagged with "latest" in production
deny[msg] {
    env := input.review.object.metadata.annotations["forge.sh/environment"]
    env == "production"
    container := input.review.object.spec.containers[_]
    endswith(container.image, ":latest")
    msg := sprintf("Container %s uses 'latest' tag in production — must use pinned version", [container.name])
}

# Block images without any tag (implicitly "latest")
deny[msg] {
    env := input.review.object.metadata.annotations["forge.sh/environment"]
    env == "production"
    container := input.review.object.spec.containers[_]
    not contains(container.image, ":")
    msg := sprintf("Container %s has no image tag — must use pinned version", [container.name])
}

# Allow images from initContainers too — check them if present
deny[msg] {
    container := input.review.object.spec.initContainers[_]
    image := container.image
    env := input.review.object.metadata.annotations["forge.sh/environment"]

    registries := approved_registries_production if env == "production"
    registries := approved_registries_nonprod if env != "production"

    not registry_is_approved(image, registries)

    msg := sprintf("Init container %s uses image %q which is not from an approved registry", [container.name, image])
}

# Helper: check if image starts with any approved registry prefix
registry_is_approved(image, registries) {
    reg := registries[_]
    startswith(image, reg)
}
