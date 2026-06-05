# SecureAI Forge


AI Application Development Stack for Regulated Environments.

A closed-loop application development platform specifically designed for **regulated environments** (federal contracting, FISMA Moderate/High, NIST 800-53, ATO-bound workloads). Developers build AI-powered applications inside a **pre-approved, pre-hardened tech stack** — nothing gets in without policy control, every dependency is auditable, and every deployment is RMF-accreditable out of the box.

## Quick Start

```bash
# Install dependencies
pnpm install

# Build all packages
pnpm build

# Run tests
pnpm test

# Run linting
pnpm lint

# Start development
pnpm dev
```

## Project Structure

```
SecureAI/
├── packages/
│   ├── shared/              # Shared types, constants, utilities
│   ├── cli/                 # Forge CLI tool
│   ├── model-proxy/         # AI model proxy microservice
│   ├── gateway-api/         # Platform API gateway
│   ├── ssp-generator/       # SSP document generator
│   └── vscode-extension/    # VS Code extension
├── operator/                # Go Kubernetes operator
├── charts/                  # Helm charts
├── policies/                # OPA Rego policies
├── environments/            # Environment templates
├── dev-container/           # Dev container image
└── pipeline/                # CI/CD templates
```

## Technology Stack

| Component | Technology |
|-----------|-----------|
| CLI, Model Proxy, Gateway API, SSP Generator | TypeScript (Node.js 22) |
| Kubernetes Operator | Go 1.23 |
| Package Manager | pnpm (workspaces) |
| Container Runtime | Docker |
| K8s Packaging | Helm 3 |

## Documentation

- [Development Plan](./DEVELOPMENT_PLAN.md)

## License

Apache-2.0
# eon
# eon
# eon
# supereon
# supereon
