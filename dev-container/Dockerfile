# forge/dev:2026.5.0
# Dev container for SecureAI Forge platform development
# Includes all tooling needed for local development and testing

FROM node:22-bookworm AS base

LABEL org.opencontainers.image.title="SecureAI Forge Dev Container"
LABEL org.opencontainers.image.description="Complete development environment for SecureAI Forge platform"
LABEL org.opencontainers.image.version="2026.5.0"
LABEL org.opencontainers.image.vendor="SecureAI"
LABEL org.opencontainers.image.licenses="MIT"

# ============================================================
# System dependencies
# ============================================================
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    git \
    jq \
    yq \
    postgresql-client \
    openssl \
    vim \
    less \
    htop \
    tmux \
    ca-certificates \
    gnupg \
    unzip \
    make \
    gcc \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# ============================================================
# Go 1.23
# ============================================================
RUN curl -sL https://go.dev/dl/go1.23.6.linux-amd64.tar.gz | tar -C /usr/local -xz
ENV PATH="/usr/local/go/bin:${PATH}"
ENV GOPATH="/home/developer/go"
ENV PATH="${GOPATH}/bin:${PATH}"

# ============================================================
# Python 3.12
# ============================================================
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3.12 \
    python3.12-venv \
    python3.12-dev \
    python3-pip \
    && rm -rf /var/lib/apt/lists/*

# ============================================================
# kubectl - Kubernetes CLI
# ============================================================
RUN curl -sLO "https://dl.k8s.io/release/$(curl -sL https://dl.k8s.io/release/stable.txt)/bin/linux/amd64/kubectl" \
    && chmod +x kubectl && mv kubectl /usr/local/bin/

# ============================================================
# helm - Kubernetes package manager
# ============================================================
RUN curl -sL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash

# ============================================================
# kustomize - Kubernetes configuration customization
# ============================================================
RUN curl -sL https://github.com/kubernetes-sigs/kustomize/releases/download/kustomize%2Fv5.6.0/kustomize_v5.6.0_linux_amd64.tar.gz \
    | tar -xz -C /usr/local/bin

# ============================================================
# trivy - Vulnerability scanner
# ============================================================
RUN curl -sfL https://raw.githubusercontent.com/aquasecurity/trivy/main/contrib/install.sh \
    | sh -s -- -b /usr/local/bin v0.59.0

# ============================================================
# grype - Vulnerability scanner (by Anchore)
# ============================================================
RUN curl -sSfL https://raw.githubusercontent.com/anchore/grype/main/install.sh \
    | sh -s -- -b /usr/local/bin v0.86.0

# ============================================================
# syft - SBOM generation tool
# ============================================================
RUN curl -sSfL https://raw.githubusercontent.com/anchore/syft/main/install.sh \
    | sh -s -- -b /usr/local/bin v1.18.0

# ============================================================
# cosign - Container image signing
# ============================================================
RUN curl -sL https://github.com/sigstore/cosign/releases/download/v2.4.1/cosign-linux-amd64 \
    -o /usr/local/bin/cosign && chmod +x /usr/local/bin/cosign

# ============================================================
# opa - Open Policy Agent CLI
# ============================================================
RUN curl -sL https://openpolicyagent.org/downloads/v1.0.0/opa_linux_amd64_static \
    -o /usr/local/bin/opa && chmod +x /usr/local/bin/opa

# ============================================================
# kind - Kubernetes IN Docker (for local cluster testing)
# ============================================================
RUN curl -sL https://kind.sigs.k8s.io/dl/v0.27.0/kind-linux-amd64 \
    -o /usr/local/bin/kind && chmod +x /usr/local/bin/kind

# ============================================================
# Shellcheck - Shell script linting
# ============================================================
RUN apt-get update && apt-get install -y --no-install-recommends \
    shellcheck \
    && rm -rf /var/lib/apt/lists/*

# ============================================================
# Create non-root developer user
# ============================================================
RUN groupadd -r developer && \
    useradd -r -g developer -m -s /bin/bash developer && \
    echo "developer ALL=(ALL) NOPASSWD:ALL" >> /etc/sudoers.d/developer && \
    chmod 0440 /etc/sudoers.d/developer

# ============================================================
# Workspace directory
# ============================================================
RUN mkdir -p /workspace && chown developer:developer /workspace
WORKDIR /workspace

# ============================================================
# Shell enhancements
# ============================================================
COPY --chown=developer:developer scripts/init.sh /home/developer/.init.sh
RUN echo "source /home/developer/.init.sh" >> /home/developer/.bashrc

# ============================================================
# Default shell and entrypoint
# ============================================================
USER developer
ENV SHELL=/bin/bash
ENV EDITOR=vim
ENV LANG=C.UTF-8

CMD ["sleep", "infinity"]
