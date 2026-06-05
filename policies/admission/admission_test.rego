package forge.admission.pod_security

import future.keywords.in

# Test: Pod with securityContext defined should not be denied
test_security_context_defined {
    deny_count := count(deny with input.review as {
        "object": {
            "spec": {
                "containers": [{
                    "name": "test-container",
                    "securityContext": {
                        "runAsNonRoot": true,
                        "allowPrivilegeEscalation": false,
                        "readOnlyRootFilesystem": true,
                    },
                }],
            },
        },
    })
    deny_count == 0
}

# Test: Pod without securityContext should be denied
test_security_context_missing {
    deny_count := count(deny with input.review as {
        "object": {
            "spec": {
                "containers": [{
                    "name": "test-container",
                }],
            },
        },
    })
    deny_count > 0
}

# Test: Pod with allowPrivilegeEscalation should be denied
test_privilege_escalation_denied {
    deny_count := count(deny with input.review as {
        "object": {
            "spec": {
                "containers": [{
                    "name": "test-container",
                    "securityContext": {
                        "runAsNonRoot": true,
                        "allowPrivilegeEscalation": true,
                        "readOnlyRootFilesystem": true,
                    },
                }],
            },
        },
    })
    deny_count > 0
}

# Test: Pod in production must have capabilities defined
test_production_capabilities_required {
    deny_count := count(deny with input.review as {
        "object": {
            "metadata": {"annotations": {"forge.sh/environment": "production"}},
            "spec": {
                "containers": [{
                    "name": "test-container",
                    "securityContext": {
                        "runAsNonRoot": true,
                        "allowPrivilegeEscalation": false,
                        "readOnlyRootFilesystem": true,
                    },
                }],
            },
        },
    })
    deny_count > 0
}

package forge.admission.resource_limits

# Test: Container with CPU/memory limits passes
test_resource_limits_defined {
    deny_count := count(deny with input.review as {
        "object": {
            "metadata": {"annotations": {"forge.sh/environment": "dev"}},
            "spec": {
                "containers": [{
                    "name": "test-container",
                    "resources": {
                        "requests": {"cpu": "500m", "memory": "512Mi"},
                        "limits": {"cpu": "1", "memory": "1Gi"},
                    },
                }],
            },
        },
    })
    deny_count == 0
}

# Test: Container without CPU limit is denied
test_resource_limits_missing_cpu_limit {
    deny_count := count(deny with input.review as {
        "object": {
            "spec": {
                "containers": [{
                    "name": "test-container",
                    "resources": {
                        "requests": {"cpu": "500m", "memory": "512Mi"},
                        "limits": {"memory": "1Gi"},
                    },
                }],
            },
        },
    })
    deny_count > 0
}

package forge.admission.approved_images

# Test: Approved registry image passes
test_approved_registry {
    deny_count := count(deny with input.review as {
        "object": {
            "metadata": {"annotations": {"forge.sh/environment": "dev"}},
            "spec": {
                "containers": [{
                    "name": "test-container",
                    "image": "harbor.forge.sh/platform/app:1.0.0",
                }],
            },
        },
    })
    deny_count == 0
}

# Test: Unapproved registry image is denied
test_unapproved_registry {
    deny_count := count(deny with input.review as {
        "object": {
            "metadata": {"annotations": {"forge.sh/environment": "production"}},
            "spec": {
                "containers": [{
                    "name": "test-container",
                    "image": "docker.io/untrusted/malicious:latest",
                }],
            },
        },
    })
    deny_count > 0
}

package forge.admission.no_privileged

# Test: Privileged container is denied
test_privileged_container_denied {
    deny_count := count(deny with input.review as {
        "object": {
            "spec": {
                "containers": [{
                    "name": "test-container",
                    "securityContext": {"privileged": true},
                }],
            },
        },
    })
    deny_count > 0
}

# Test: Non-privileged container passes
test_non_privileged_container_allowed {
    deny_count := count(deny with input.review as {
        "object": {
            "spec": {
                "containers": [{
                    "name": "test-container",
                    "securityContext": {
                        "runAsNonRoot": true,
                        "privileged": false,
                    },
                }],
            },
        },
    })
    # Will still be denied by pod_security for missing readOnlyRootFilesystem
    # But no_privileged itself should not deny
    not deny[_] with input.review as {
        "object": {
            "spec": {
                "containers": [{
                    "name": "test-container",
                    "securityContext": {
                        "runAsNonRoot": true,
                        "privileged": false,
                    },
                }],
            },
        },
    }
}

package forge.admission.readonly_rootfs

# Test: Read-only rootfs passes
test_readonly_rootfs_allowed {
    deny_count := count(deny with input.review as {
        "object": {
            "spec": {
                "containers": [{
                    "name": "test-container",
                    "securityContext": {"readOnlyRootFilesystem": true},
                }],
            },
        },
    })
    deny_count == 0
}

# Test: Writable rootfs is denied
test_writable_rootfs_denied {
    deny_count := count(deny with input.review as {
        "object": {
            "spec": {
                "containers": [{
                    "name": "test-container",
                    "securityContext": {"readOnlyRootFilesystem": false},
                }],
            },
        },
    })
    deny_count > 0
}

package forge.admission.approved_labels

# Test: All required labels present — passes
test_required_labels_present {
    deny_count := count(deny with input.review as {
        "object": {
            "metadata": {
                "name": "api-server",
                "namespace": "forge-dev",
                "labels": {
                    "forge.sh/environment": "dev",
                    "forge.sh/component": "api-server",
                    "forge.sh/team": "platform",
                    "forge.sh/tier": "backend",
                },
                "annotations": {
                    "forge.sh/environment": "dev",
                },
            },
            "spec": {"containers": [{"name": "app"}]},
        },
    })
    deny_count == 0
}

# Test: Missing required label — denied
test_missing_required_label {
    deny_count := count(deny with input.review as {
        "object": {
            "metadata": {
                "name": "bad-pod",
                "namespace": "forge-dev",
                "labels": {
                    "forge.sh/environment": "dev",
                },
                "annotations": {
                    "forge.sh/environment": "dev",
                },
            },
            "spec": {"containers": [{"name": "app"}]},
        },
    })
    deny_count > 0
}
