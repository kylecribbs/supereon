FROM node:22-alpine

WORKDIR /app

# Install dependencies
COPY packages/ws-proxy/package.json ./
RUN npm install

# Copy source and build
COPY packages/ws-proxy/tsconfig.json ./
COPY packages/ws-proxy/src ./src
RUN npm run build

# Production image
FROM node:22-alpine

WORKDIR /app

COPY --from=0 /app/dist ./dist
COPY --from=0 /app/node_modules ./node_modules
COPY --from=0 /app/package.json ./

ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080

CMD ["node", "dist/server.js"]
