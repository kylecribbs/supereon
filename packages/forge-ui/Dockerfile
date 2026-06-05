# Forge UI — Next.js Application
FROM node:22-slim AS base

# Install pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

# Copy workspace configs
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/forge-ui/package.json packages/forge-ui/

# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy source
COPY packages/shared/ packages/shared/
COPY packages/forge-ui/ packages/forge-ui/

# Build
RUN pnpm --filter @forge/shared build
RUN pnpm --filter @forge/forge-ui build

# Production image
FROM node:22-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=base /app/packages/forge-ui/.next/standalone ./
COPY --from=base /app/packages/forge-ui/.next/static ./packages/forge-ui/.next/static
COPY --from=base /app/packages/forge-ui/public ./packages/forge-ui/public

USER nextjs

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "packages/forge-ui/server.js"]
