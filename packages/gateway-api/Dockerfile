# Gateway API — Multi-stage production build
# Platform API microservice
# Build from repo root: docker build -t forge/gateway-api:0.1.0 -f packages/gateway-api/Dockerfile .

# Stage 1: Build
FROM node:22-alpine AS builder
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

# Copy root workspace manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./

# Copy package manifests for workspace resolution
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY packages/gateway-api/package.json packages/gateway-api/tsconfig.json ./packages/gateway-api/

# Install all dependencies (including dev for build)
RUN pnpm install --frozen-lockfile

# Copy source files
COPY packages/shared/src ./packages/shared/src
COPY packages/gateway-api/src ./packages/gateway-api/src

# Build shared first, then gateway-api
RUN pnpm --filter @forge/shared build
RUN pnpm --filter @forge/gateway-api build

# Stage 2: Production runner
FROM node:22-slim AS runner
RUN groupadd -r forge && useradd -r -g forge forge
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

# Copy production dependencies
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/gateway-api/package.json ./packages/gateway-api/
RUN pnpm install --prod

# Copy built assets
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/gateway-api/dist ./packages/gateway-api/dist

ENV NODE_ENV=production
EXPOSE 8080
USER forge
CMD ["node", "packages/gateway-api/dist/index.js"]
