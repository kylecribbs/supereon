# Model Proxy — Multi-stage production build
# In-cluster AI model access gateway
# Build from repo root: docker build -t forge/model-proxy:0.1.0 -f packages/model-proxy/Dockerfile .

# Stage 1: Build
FROM node:22-alpine AS builder
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

# Copy root workspace manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./

# Copy package manifests for workspace resolution
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY packages/model-proxy/package.json packages/model-proxy/tsconfig.json ./packages/model-proxy/

# Install all dependencies (including dev for build)
RUN pnpm install --frozen-lockfile

# Copy source files
COPY packages/shared/src ./packages/shared/src
COPY packages/model-proxy/src ./packages/model-proxy/src

# Build shared first, then model-proxy
RUN pnpm --filter @forge/shared build
RUN pnpm --filter @forge/model-proxy build

# Stage 2: Production runner
FROM node:22-slim AS runner
RUN groupadd -r forge && useradd -r -g forge forge
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

# Copy production dependencies
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/model-proxy/package.json ./packages/model-proxy/
RUN pnpm install --prod

# Copy built assets
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/model-proxy/dist ./packages/model-proxy/dist

# Model registry config mount point
RUN mkdir -p /config

USER forge
EXPOSE 8080
ENV PORT=8080
ENV NODE_ENV=production

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://localhost:8080/health').then(r => r.status === 200 ? process.exit(0) : process.exit(1)).catch(() => process.exit(1))"

ENTRYPOINT ["node", "packages/model-proxy/dist/index.js"]
