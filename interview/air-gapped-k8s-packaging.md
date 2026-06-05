---
sessionID: ses_19e479c07ffedCqKVoufyRz0yw
baseMessageCount: 0
updatedAt: 2026-05-26T01:59:56.377Z
---

# I need to be able to package this up entirely and deploy it easily in a self-hosted, disconnected/air-gapped environment. I want someone to be able to install this pretty dang easy and the only thing we can assume is that they have a kubernetes cluster already.

## Current spec

SecureAI Forge air-gapped packaging — complete spec: The existing @forge/cli is extended with `forge install`, `forge upgrade`, and `forge package` commands. The installer loads container images, installs all 9 Helm charts (--skip flags for individual components), auto-detects or deploys a lightweight container registry, auto-detects or deploys nginx-ingress, bundles cert-manager with self-signed TLS (BYO option), and deploys bundled PostgreSQL with required extensions (pgvector, pgmq, pg_cron, pgaudit, pgcrypto). Configuration uses an interactive wizard on first run that persists to forge-config.yaml for subsequent runs and upgrades. Everything is fully declarative — the installer converges the cluster to the desired state each time using idempotent schema DDL and upsert data seeds. No migration history tracking. Upgrades are best-effort with verbose failure diagnostics; most upgrades are container image swaps. The offline bundle is a versioned .tar.gz (forge-vX.Y.Z/{images/,charts/,migrations/,bin/,config/}) with manifest.json and SHA256 checksums. Bundles are produced via CI (GitHub Actions on tag → GitHub Releases) and `forge package` CLI for custom builds. amd64 only initially, arm64 as a future milestone. No AI models bundled — model-proxy connects to deployer-provided backends (Ollama, Bedrock, OpenAI-compatible) with documentation on recommended models.

## Q&A history

Q: What should the primary install artifact be for the air-gapped deployment?
A: Full offline installer script (bash/Go CLI) that loads images, installs charts, bootstraps config in one command

Q: How should AI models be handled in the disconnected environment?
A: ship no models, but have easy instructions to connect to bedrock, ollama, llama server, etc etc as well as recommended ai models

Q: Which components are required in the base air-gapped install vs. optional add-ons?
A: Full platform: all 9 charts installed by default, with flags to skip individual components

Q: How should container images be delivered to the air-gapped Kubernetes cluster?
A: Installer detects if a registry exists; if not, deploys a lightweight one (e.g., registry:2) and loads images

Q: How should the deployer provide configuration (passwords, domain, AI endpoints, etc.) to the installer?
A: Both: interactive wizard on first run, saves to config file for subsequent runs and upgrades

Q: How should TLS/certificates be handled in the air-gapped environment?
A: Installer bundles cert-manager and auto-generates self-signed certs (with option to BYO)

Q: How should platform upgrades work in the air-gapped environment?
A: same as installer, but it should always be declarative. So it can go from version 1 all the way to version 20 no problem

Q: How should users access the Forge UI in the air-gapped cluster?
A: Support both: auto-detect existing ingress, deploy nginx-ingress if none found

Q: What CPU architectures should the container images support?
A: amd64 only for now, arm64 as a future milestone

Q: How should the offline bundle artifact be produced and distributed?
A: Both: CI produces official releases, `forge package` available for custom/internal builds

Q: How should PostgreSQL be handled in the air-gapped install?
A: should be a bundled postgres because it will require multiple postgres plugins potentially. like pgvector, pg cache, etc etc

Q: What should the offline bundle (.tar.gz) contain and how should it be organized?
A: Versioned structure: forge-v1.2.3/{images/,charts/,migrations/,bin/,config/} with a manifest.json listing all contents and SHA256 checksums

Q: How should PostgreSQL schema migrations be managed between versions?
A: Can we not have it always as a declarative schema? And then the things that need data entered we have that as well declarative

Q: How should the installer track what version is currently installed?
A: Do we care if its always declarative? It should always be the exact state of the newest version

Q: If an install or upgrade fails partway through (schema partially applied, Helm chart error), what should happen?
A: Best effort, but it should be pretty verbose on the issues and should be pretty easy to deploy as it should be mostly swapping out containers and such with the newest version

Q: Should the offline installer be part of the existing forge CLI or a separate standalone binary?
A: Extend the existing @forge/cli — add `forge install`, `forge upgrade`, `forge package` commands to the existing CLI
