# Multi-stage build for forge CLI
FROM node:22-alpine AS builder
WORKDIR /app
RUN corepack enable
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/cli/package.json packages/cli/
RUN pnpm install --frozen-lockfile
COPY packages/shared/ packages/shared/
COPY packages/cli/ packages/cli/
RUN pnpm --filter @forge/cli build

FROM node:22-alpine AS runtime
RUN addgroup -g 1001 forge && adduser -u 1001 -G forge -s /bin/sh -D forge
WORKDIR /home/forge
COPY --from=builder /app/packages/cli/dist ./dist
COPY --from=builder /app/packages/cli/node_modules ./node_modules
COPY --from=builder /app/packages/cli/package.json ./
USER forge
ENTRYPOINT ["node", "dist/index.js"]
