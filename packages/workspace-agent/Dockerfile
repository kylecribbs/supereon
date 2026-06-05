# Workspace Agent — Multi-stage production build
# Runs inside each workspace namespace alongside the user's code
# Includes code-server (VS Code in browser) for IDE capabilities
# Build from repo root: docker build -t forge/workspace-agent:latest -f packages/workspace-agent/Dockerfile .

# Stage 1: Build
FROM node:22-slim AS builder
RUN apt-get update && apt-get install -y python3 make g++ git curl && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

# Copy root workspace manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./

# Copy workspace-agent package manifest for workspace resolution
COPY packages/workspace-agent/package.json packages/workspace-agent/tsconfig.json ./packages/workspace-agent/

# Install all dependencies (including dev for build)
# Force node-pty to build from source (no linux prebuilds available)
RUN pnpm install --frozen-lockfile

# Copy source files
COPY packages/workspace-agent/src/ ./packages/workspace-agent/src/

# Build
RUN pnpm --filter @forge/workspace-agent build

# Stage 2: Production runner
FROM node:22-slim AS runner
RUN apt-get update && apt-get install -y git curl python3 make g++ && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

# Install code-server (VS Code in browser)
RUN curl -fsSL https://code-server.dev/install.sh | sh

# Create workspace directory with proper ownership
RUN mkdir -p /workspace && chown node:node /workspace && \
    mkdir -p /home/node/.config/code-server && \
    printf 'bind-addr: 0.0.0.0:8080\nauth: none\ncert: false\n' > /home/node/.config/code-server/config.yaml && \
    chown -R node:node /home/node/.config

# Copy production dependencies
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/workspace-agent/package.json ./packages/workspace-agent/

# Install prod deps AND build native modules (node-pty) from source
# pnpm doesn't compile native modules by default — force rebuild
RUN pnpm install --prod && \
    cd /app/node_modules/.pnpm/node-pty@*/node_modules/node-pty && \
    npx --yes node-gyp rebuild 2>&1 || echo "node-pty build failed, will use fallback"

# Ensure node-pty is resolvable from the app's require() calls.
# pnpm uses .pnpm virtual store — create a direct symlink in packages/workspace-agent.
RUN mkdir -p /app/packages/workspace-agent/node_modules && \
    ln -sf /app/node_modules/.pnpm/node-pty@1.*/node_modules/node-pty /app/packages/workspace-agent/node_modules/node-pty

# Copy built assets
COPY --from=builder /app/packages/workspace-agent/dist ./packages/workspace-agent/dist

# Copy startup script
COPY packages/workspace-agent/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

USER node
EXPOSE 8090 8080
ENV PORT=8090
ENV NODE_ENV=production
ENV WORKSPACE_PATH=/workspace

# Run code-server (VS Code IDE) + workspace-agent (file ops, health)
CMD ["/entrypoint.sh"]
