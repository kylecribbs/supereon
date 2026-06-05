# AGENTS.md — Persistent Context for AI Agents

This file is read by OpenCode at the start of every session. Keep it factual, concise, and up-to-date.

---

## Project: SecureAI Forge

AI-powered application development platform for self-hosted and government-regulated environments. Users create workspaces, each workspace gets its own Kubernetes namespace with a running container. The platform provides an AI chat that can directly execute file operations and terminal commands inside workspace containers.

---

## Architecture

```
Browser → ingress-nginx → ws-proxy (auth) → forge-ui (Next.js) → PostgreSQL
                                                       ↓
                                              workspace-agent (per workspace, in its own K8s namespace)
                                              - File ops (read/write/list/delete) on port 8090
                                              - Command execution on port 8090
                                              - code-server (VS Code in browser) on port 8080
                                              - Bearer token auth, path traversal protection
```

### Key Namespaces
- `forge-ui` — forge-ui app + ws-proxy
- `shared-services` — postgres, model-proxy, gateway-api
- `forge-kyle-test` — example workspace (one per workspace)
- `forge-operator-system` — K8s operator that creates/manages workspaces

---

## Monorepo Structure

```
SecureAI/
├── packages/
│   ├── forge-ui/           # Next.js web app (main UI + API)
│   ├── workspace-agent/    # Runs inside each workspace container
│   ├── ws-proxy/           # Authenticates and proxies requests to forge-ui
│   ├── model-proxy/        # AI model proxy (rate limiting, routing)
│   ├── gateway-api/        # API gateway (auth, RBAC, audit)
│   ├── shared/             # Shared types and utilities
│   ├── cli/                # CLI tool
│   └── ssp-generator/      # System Security Plan generator
├── charts/                 # Helm charts for every component
│   ├── forge-platform/     # Umbrella chart
│   ├── forge-ui/
│   ├── workspace-agent/
│   ├── postgres/
│   └── ...
├── BUILD_AND_DEPLOY.md     # Full build & deployment guide
└── PLAN.md                 # Active project plan (scrum/agentic chat revamp)
```

---

## Build & Deploy (Quick Reference)

### Build forge-ui
```bash
docker build -t forge/forge-ui:v0.1.XX-scrum -f packages/forge-ui/Dockerfile .
```
Must build from repo root (monorepo with pnpm workspaces).

### Deploy to cluster
```bash
kind load docker-image forge/forge-ui:v0.1.XX-scrum --name desktop
kubectl set image deployment/forge-ui forge-ui=forge/forge-ui:v0.1.XX-scrum -n forge-ui
kubectl rollout status deployment/forge-ui -n forge-ui --timeout=120s
```

### Current image in cluster
Check with: `kubectl get deployment forge-ui -n forge-ui -o jsonpath='{.spec.template.spec.containers[0].image}'`

Full details: `BUILD_AND_DEPLOY.md`

---

## Database

- PostgreSQL at `postgres.shared-services.svc.cluster.local:5432/forge_ui`
- Migrations run automatically on startup in `src/lib/db.ts` (inline, not separate SQL files)
- Schema: `forge_ui` — all tables prefixed with the schema name
- Key tables: `workspaces`, `ai_sessions`, `session_messages`, `agents`, `ai_providers`, `agent_model_mapping`, `scrum_epics`, `scrum_stories`, `scrum_tasks`

### Connect
```bash
kubectl exec -n shared-services postgres-0 -- psql -U forge -d forge_ui
```

---

## Authentication

- JWT session cookies (`forge_session`) validated by ws-proxy middleware
- ws-proxy extracts user ID, sets `x-user-id` header for forge-ui
- JWT secret stored in K8s secret `forge-ui-jwt`
- Dev secret: `forge-jwt-secret-dev-change-me-in-prod`
- Workspace agent auth: Bearer token per workspace (stored in `workspaces.agent_token`)

### Testing API routes
Can't test with just `x-user-id` header — must provide valid `forge_session` cookie. Generate JWT:
```bash
kubectl exec -n forge-ui deploy/forge-ui -- node -e "
const crypto = require('crypto');
const h = Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url');
const p = Buffer.from(JSON.stringify({sub:'<user-id>',email:'kyle@test.com',role:'admin',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');
const s = crypto.createHmac('sha256',process.env.JWT_SECRET).update(h+'.'+p).digest('base64url');
console.log(h+'.'+p+'.'+s);
"
```

---

## AI Chat System

### Route
`/api/workspaces/[id]/chat/ai` — uses Vercel AI SDK v4 (`ai@4.3.19`, `@ai-sdk/react@1.2.12`)

### How it works
1. `useChat()` hook on client sends messages to the route
2. Route resolves provider config from DB (`agent_model_mapping` → `ai_providers`)
3. Creates OpenAI-compatible provider via `@ai-sdk/openai`
4. `streamText()` with `tools` and `maxSteps: 10` for multi-turn tool use
5. AI can call workspace tools that execute against the workspace agent HTTP API
6. Results stream back via AI SDK data stream protocol

### Workspace Tools (AI SDK tool calling)
Defined in `src/lib/workspace-tools.ts`. Bound to workspace agent URL + token from DB.
- `create_file` — PUT to workspace agent `/files/content?path=...`
- `read_file` — GET from workspace agent `/files/content?path=...`
- `list_files` — GET from workspace agent `/files`
- `delete_file` — DELETE from workspace agent `/files/content?path=...`
- `run_command` — POST to workspace agent `/execute` with `{ command, cwd?, timeout? }`

### Session Persistence
- Session created on first message, `X-Session-Id` header returned
- Client sends `sessionId` in request body on subsequent messages
- Messages saved to `ai_sessions.messages` (JSONB) + `session_messages` (normalized)
- `onFinish` callback in `streamText` saves assistant response

### Slash Commands
Detected by `isSlashCommand()` in client. Non-plan commands (`/status`, `/continue`, `/approve`, etc.) return JSON via separate fetch. `/plan` goes through normal AI SDK stream.

### Key Files
- `packages/forge-ui/src/app/api/workspaces/[id]/chat/ai/route.ts` — AI SDK streaming route
- `packages/forge-ui/src/components/chat/chat-panel.tsx` — Chat UI with `useChat()`
- `packages/forge-ui/src/components/chat/session-sidebar.tsx` — Session accordion
- `packages/forge-ui/src/lib/workspace-tools.ts` — AI SDK tool definitions
- `packages/forge-ui/src/lib/scrum-engine.ts` — Slash command handler
- `packages/forge-ui/src/lib/slash-commands.ts` — Command parser
- `packages/forge-ui/src/lib/agent-registry.ts` — Agent/model config from DB
- `packages/forge-ui/src/lib/scrum-service.ts` — Scrum CRUD operations

---

## Workspace Agent

Runs in every workspace container. TypeScript app at `packages/workspace-agent/`.

**Endpoints** (all require `Authorization: Bearer <token>` except `/health`):
- `GET /health` — health check (no auth)
- `GET /files?path=...` — list directory
- `GET /files/content?path=...` — read file
- `PUT /files/content?path=...` — write file (body = content, Content-Type: text/plain)
- `DELETE /files/content?path=...` — delete file
- `POST /execute` — run command `{ command, args?, cwd?, timeout?, env? }`

**Security**: Path traversal protection, token auth, workspace-scoped directory.

**Container also runs**: code-server (VS Code in browser) on port 8080, entrypoint initializes git repo.

---

## Scrum Board System

### Hierarchy: Epic → Story → Task
### Status lifecycle: Backlog → To Do → In Progress → Test → Human Review → Done
### Tables: `scrum_epics`, `scrum_stories`, `scrum_tasks`
### Slash commands: `/plan`, `/continue`, `/execute`, `/pause`, `/approve`, `/reject`, `/assign`, `/prioritize`, `/status`

---

## Test Data

- Workspace ID: `ec76191e-b5b7-47c6-a5f5-bbf640773b6a`
- Workspace slug: `kyle-test`
- Workspace namespace: `forge-kyle-test`
- Workspace pod: `workspace-kyle-test-cd795997-bltkw`
- User ID: `2235f534-feef-448a-967c-89a37dd9b3c0`
- Workspace agent URL: `http://workspace-kyle-test.forge-kyle-test.svc.cluster.local:8090`
- Workspace agent token: `bcfd52d1-6493-4702-9a18-5083c70692b5`
- AI provider: orchestrator → `openai/gpt-4o` via `http://host.docker.internal:8080/v1`
- DB connection: `postgresql://forge:forgepassword@postgres.shared-services.svc.cluster.local:5432/forge_ui`

---

## AI SDK v4 API Notes

Installed: `ai@4.3.19`, `@ai-sdk/react@1.2.12`, `@ai-sdk/openai@1.x`

- `useChat({ api, body, initialMessages, onResponse, onFinish, onError })` — client hook
- `handleSubmit(e, { body: { sessionId } })` — per-request body merge
- `streamText({ model, system, messages, tools, maxSteps, onFinish })` — server
- `tool({ description, parameters: z.object({...}), execute: async (args) => result })` — tool definition
- `toDataStreamResponse()` — returns AI SDK data stream (not SSE)
- v4 uses `parameters` (not `inputSchema`), `maxSteps` (not `stopWhen`)
- `onResponse: (response) => {}` — can read response headers (e.g. X-Session-Id)

---

## Known Issues / Gotchas

- Middleware requires `forge_session` cookie — can't test API with just `x-user-id` header
- Next.js `output: "standalone"` means `pg` must be in `serverExternalPackages`
- Docker builds must run from repo root, not package directory
- Helm chart `values.yaml` defaults image tag to `latest` — use `kubectl set image` for specific tags
- Nginx ingress has `proxy-buffering: off` required for AI streaming
- Old custom SSE route (`chat/stream/route.ts`) and `use-chat-stream.ts` hook still exist — superseded by AI SDK but not yet cleaned up
