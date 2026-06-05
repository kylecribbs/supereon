# SecureAI Forge — Web UI Design Document

> Status: **DRAFT** — awaiting review before implementation
> Package: `packages/forge-ui/`
> Stack: Next.js 15 + React 19 + TypeScript + xterm.js + Monaco Editor
> Comparable to: Kilo Code (AI coding assistant baked into the web UI)

---

## 1. Vision

A custom web application that is **the** developer interface for the SecureAI Forge platform. The AI coding assistant is built directly into the web UI — not wrapping OpenCode, not a separate tool. Like Kilo Code, the web UI *is* the AI. It connects to the platform's model-proxy for its AI backend, has full platform context baked in, and provides workspaces where teams collaborate in real-time to build, deploy, and manage applications.

**No external AI tools. No CLI as primary interface. No VS Code dependency.** The browser is the IDE.

---

## 2. Design Decisions (Confirmed)

| Decision | Choice | Rationale |
|----------|--------|-----------|
| AI integration | Baked into the web UI | Like Kilo Code — the web UI IS the AI assistant, not a wrapper around OpenCode |
| Workspace isolation | 1 K8s namespace per workspace | Full isolation, operator-managed ResourceQuotas and NetworkPolicies |
| Container runtime | K8s Deployment or StatefulSet | Deployment for stateless workspaces, StatefulSet for stateful services |
| Collaboration | Co-editing | Multiple users share the same workspace, create different AI sessions, see each other's sessions |
| AI model backend | Platform model-proxy | Everything uses the internal AI proxy → routes to whatever the deployer configured |

---

## 3. Core Concepts

### Workspace
- One workspace per application
- Each workspace gets its own K8s namespace: `forge-<slug>`
- Contains: code files, CRD manifests, pipeline configs, compliance state, AI sessions
- Backed by a K8s Deployment running a workspace container + persistent volume
- Users are invited with roles: `owner`, `editor`, `viewer`
- Multiple users can co-edit simultaneously, each with their own AI chat session

### AI Engine (Baked Into the UI)
- The web UI has its own AI assistant system — NOT OpenCode running in a container
- All AI calls go through the platform's model-proxy (`http://model-proxy.shared-services:8080/v1/`)
- The AI has full platform context baked in:
  - All 6 CRD schemas (App, ForgeDeployment, ModelRegistry, SecretRequest, ApprovalRequest, AccessRequest)
  - Gateway API endpoint reference
  - Platform constraints (PostgreSQL only, model-proxy only, secrets via CRDs)
  - Compliance rules (NIST 800-53, data classification, ABAC policies)
  - Architecture diagram and service connections
- Users interact with the AI via chat, and the AI can:
  - Generate code and write files
  - Create/apply CRD manifests
  - Trigger deployments via Gateway API
  - Run compliance checks
  - Answer questions about the platform

### Workspace Container
- Each workspace spins up a container for code execution and terminal access
- Container includes: Node.js, git, kubectl, pnpm, and workspace tools
- Files stored on a persistent volume mounted at `/workspace`
- Container lifecycle: create → running → stopped → deleted
- One container per workspace, shared among workspace members
- WebSocket bridge for terminal access from the web UI

### User Identity
- OIDC/SAML SSO (same as the rest of the platform)
- No local user database — identity from IdP
- Groups/roles from IdP claims mapped to platform RBAC

### Sessions
- Each user in a workspace has their own AI chat session
- Sessions are visible to other workspace members (transparency)
- Users can see what others are asking the AI and what code is being generated
- Session history persisted in PostgreSQL

---

## 4. Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│  Browser                                                         │
│  ┌────────────────────────────────────────────────────────────┐  │
│  │  Forge UI (Next.js)                                       │  │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────┐  │  │
│  │  │Dashboard │ │Workspace │ │Terminal  │ │  AI Chat      │  │  │
│  │  │          │ │ Builder  │ │(xterm.js)│ │ (baked-in)    │  │  │
│  │  └──────────┘ └──────────┘ └──────────┘ └──────────────┘  │  │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────┐  │  │
│  │  │Pipeline  │ │Compliance│ │Code Editor│ │Sessions      │  │  │
│  │  │Designer  │ │Dashboard │ │(Monaco)  │ │(collab view) │  │  │
│  │  └──────────┘ └──────────┘ └──────────┘ └──────────────┘  │  │
│  └────────────────────────────────────────────────────────────┘  │
│         │ REST/WebSocket        │ AI Chat (to model-proxy)       │
└─────────┼───────────────────────┼────────────────────────────────┘
          │                       │
┌─────────▼───────────────────────▼────────────────────────────────┐
│  Forge UI Server (Next.js API Routes + AI Engine)                │
│                                                                   │
│  ┌─────────────────┐  ┌──────────────────────────────────────┐  │
│  │ API Routes       │  │ AI Engine                            │  │
│  │ /api/workspaces  │  │ • Platform context (always loaded)   │  │
│  │ /api/auth/*      │  │ • CRD schemas, API reference        │  │
│  │ /api/terminal/*  │  │ • Sends to model-proxy /v1/chat     │  │
│  │ /api/sessions/*  │  │ • Tool use: file edit, CRD apply,   │  │
│  │ /api/platform/*  │  │   deploy, compliance, etc.           │  │
│  └─────────────────┘  │ • Streaming responses via SSE         │  │
│                        └──────────────────────────────────────┘  │
└──────────┬──────────────┬──────────────────┬─────────────────────┘
           │              │                  │
           ▼              ▼                  ▼
    ┌────────────┐ ┌──────────────┐ ┌─────────────────────┐
    │ Gateway    │ │ Model Proxy  │ │ K8s API             │
    │ API        │ │              │ │ (workspace pods,    │
    │            │ │ AI Backend   │ │  PVCs, CRDs)        │
    └────────────┘ └──────────────┘ └─────────────────────┘
                          │
                          ▼
                  ┌──────────────┐
                  │ AI Provider  │
                  │ (OpenAI,     │
                  │  Anthropic,  │
                  │  Ollama,     │
                  │  etc.)       │
                  └──────────────┘
                  (configured by platform deployer)
```

---

## 5. Pages & Features

### 5.1 Landing / Dashboard (`/`)
- List of user's workspaces with status (running/stopped/error)
- "Create Workspace" button → interview flow
- Platform health indicators (gateway-api, model-proxy, postgres)
- Recent activity feed (deployments, compliance events, audit logs)
- Active sessions from team members (live indicators)

### 5.2 Create Workspace (`/workspaces/new`)
Two flows:
1. **AI Interview**: Chat-based — user describes what they want, AI generates the project scaffold and GOAL_PLAN.md
2. **Template**: Pick from pre-built templates (AI chatbot, RAG pipeline, API server, etc.)

Interview flow:
```
[AI Chat Panel]
  AI: What are you building?
  User: A customer support chatbot using GPT-4o
  AI: What language? How should it store conversation history?
  User: TypeScript, PostgreSQL
  AI: What's the data classification? Any compliance requirements?
  User: Internal, just default NIST controls
  AI: Generating your workspace...
  [Progress bar: Creating namespace → Creating CRDs → Scaffolding code → Registering models → Done]
```

### 5.3 Workspace View (`/workspaces/:id`)
Tabbed interface with sidebar showing active collaborator sessions:

| Tab | Content |
|-----|---------|
| **Chat** | AI chat interface — baked-in AI with full platform context, streaming responses, tool use |
| **Code** | Monaco editor showing workspace files, real-time co-editing |
| **Terminal** | Full terminal access to the workspace container (xterm.js) |
| **Pipeline** | Visual pipeline designer — init → build → test → deploy stages |
| **Deployments** | Deployment history, current status, rollback |
| **Compliance** | NIST 800-53 controls, SSP, drift, audit logs |
| **Models** | Model registry, usage, costs |
| **Secrets** | SecretRequest management (never shows values) |
| **Sessions** | See all active AI sessions from workspace members |
| **Settings** | Workspace settings, member management, RBAC |

### 5.4 Pipeline Designer (`/workspaces/:id/pipeline`)
- Drag-and-drop visual pipeline builder
- Stages: Init → Build → Scan → Test → Deploy → Verify
- Each stage maps to platform actions (CRD apply, kubectl, health check)
- Pipeline configs stored as YAML in the workspace

### 5.5 Compliance Dashboard (`/workspaces/:id/compliance`)
- NIST 800-53 control coverage (implemented/partial/planned)
- Drift detection alerts
- SSP document generation
- Audit log viewer with filters

### 5.6 Admin View (`/admin`) — Platform deployers only
- All workspaces, resource usage
- User management (via IdP group mapping)
- Platform configuration (ABAC policies, model registry, Helm values)
- System health

---

## 6. Workspace Container Architecture

### Image
```dockerfile
FROM node:22-slim
# Install workspace tools (git, kubectl, pnpm, build-essentials)
# Mount workspace PVC at /workspace
# Run WebSocket-to-PTY bridge for terminal access
# NO OpenCode — AI is in the web UI, not in the container
```

### Lifecycle
```
Create Workspace:
  1. Create K8s namespace: forge-<slug>
  2. Apply App CRD → operator creates ResourceQuota, NetworkPolicy
  3. Create PVC for workspace files
  4. Create K8s Deployment (workspace container) in the namespace
  5. Scaffold project files from interview/template
  6. User connects via browser

Stop Workspace:
  1. Scale deployment to 0
  2. PVC persists

Delete Workspace:
  1. Delete deployment + PVC
  2. Delete App CRD → operator cleans up namespace
```

### Container Types
- **Deployment**: For standard application workspaces (stateless code + PVC)
- **StatefulSet**: When the workspace creates a stateful service (database, queue, etc.)

### Terminal Bridge
- Container runs a WebSocket-to-PTY bridge
- Web UI connects via `/api/workspaces/:id/terminal` → proxied to container
- Multiple users can attach to the same terminal (collaborative)

---

## 7. AI Engine (Baked Into the UI)

### How It Works
1. User types a message in the Chat tab
2. Forge UI server constructs a prompt with:
   - User's message
   - Full platform context (CRD schemas, API reference, constraints)
   - Current workspace state (files, manifests, recent changes)
   - Conversation history
3. Sends to model-proxy `/v1/chat/completions` as an OpenAI-compatible request
4. Streams the response back to the browser via SSE
5. If the AI uses tools (file edit, CRD apply, deploy, etc.), the server executes them

### AI Tools (Function Calling)
The AI can use these tools through OpenAI-compatible function calling:

| Tool | What It Does |
|------|-------------|
| `create_file` | Create a new file in the workspace |
| `edit_file` | Edit an existing file in the workspace |
| `read_file` | Read a file from the workspace |
| `list_files` | List workspace directory contents |
| `apply_crd` | Apply a CRD manifest via kubectl |
| `get_crd_status` | Get CRD status from the cluster |
| `deploy` | Deploy via Gateway API |
| `get_deployment_status` | Check deployment status |
| `run_compliance_check` | Trigger compliance checks |
| `generate_ssp` | Generate System Security Plan |
| `create_secret_request` | Create a SecretRequest CRD |
| `register_model` | Register a model in ModelRegistry |
| `list_models` | List available models |
| `run_terminal_command` | Execute a command in the workspace container |

### Platform Context (Always Included)
Every AI request includes this system prompt:
- Architecture: how postgres, model-proxy, gateway-api, operator, and K8s connect
- CRD schemas: all 6 CRD types with field definitions and examples
- API reference: all gateway-api and model-proxy endpoints
- Constraints: PostgreSQL ONLY, model-proxy ONLY for AI, SecretRequest CRDs ONLY for secrets
- Data classification rules and compliance requirements
- RBAC roles and environment promotion rules

---

## 8. API Routes

### Auth
```
GET  /api/auth/login     → Redirect to IdP
GET  /api/auth/callback  → OIDC callback, set session
POST /api/auth/logout    → Clear session
GET  /api/auth/me        → Current user info
```

### Workspaces
```
GET    /api/workspaces              → List user's workspaces
POST   /api/workspaces              → Create workspace (from interview or template)
GET    /api/workspaces/:id          → Workspace detail
DELETE /api/workspaces/:id          → Delete workspace
POST   /api/workspaces/:id/start    → Start workspace container
POST   /api/workspaces/:id/stop     → Stop workspace container
GET    /api/workspaces/:id/status   → Container status
GET    /api/workspaces/:id/files    → List workspace files
GET    /api/workspaces/:id/files/*  → Get file content
PUT    /api/workspaces/:id/files/*  → Update file content
```

### Workspace Members
```
GET    /api/workspaces/:id/members          → List members
POST   /api/workspaces/:id/members          → Invite member
DELETE /api/workspaces/:id/members/:userId   → Remove member
PATCH  /api/workspaces/:id/members/:userId   → Update role
```

### AI Sessions
```
GET   /api/workspaces/:id/sessions           → List all sessions (collab visibility)
POST  /api/workspaces/:id/sessions           → Create new session
GET   /api/workspaces/:id/sessions/:sid      → Get session history
POST  /api/workspaces/:id/sessions/:sid/chat → Send message, get streaming response (SSE)
DELETE /api/workspaces/:id/sessions/:sid     → End session
```

### Terminal
```
WS  /api/workspaces/:id/terminal  → WebSocket terminal connection
```

### Platform Proxies
```
ANY /api/platform/gateway/*  → Proxy to Gateway API
ANY /api/platform/models/*   → Proxy to Model Proxy
ANY /api/platform/k8s/*      → Proxy to K8s API (limited)
```

---

## 9. Data Model (PostgreSQL)

### Existing tables (shared-services postgres)
All audit, compliance, and model cost data is already in the platform's PostgreSQL.

### New tables (forge_ui schema)
```sql
CREATE SCHEMA IF NOT EXISTS forge_ui;

CREATE TABLE forge_ui.workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  owner_id TEXT NOT NULL,           -- OIDC sub
  app_cr_name TEXT,                 -- K8s App CR name
  namespace TEXT,                   -- K8s namespace (forge-<slug>)
  template TEXT,                    -- Template used (or 'interview')
  status TEXT NOT NULL DEFAULT 'creating', -- creating, running, stopped, error, deleted
  container_pod TEXT,               -- Current pod name
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE forge_ui.workspace_members (
  workspace_id UUID REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,            -- OIDC sub
  role TEXT NOT NULL DEFAULT 'viewer', -- owner, editor, viewer
  invited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  accepted_at TIMESTAMPTZ,
  PRIMARY KEY (workspace_id, user_id)
);

CREATE TABLE forge_ui.workspace_activity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
  user_id TEXT,
  action TEXT NOT NULL,             -- created, deployed, compliance_check, etc.
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE forge_ui.ai_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,            -- OIDC sub
  title TEXT,                       -- Auto-generated from first message
  messages JSONB NOT NULL DEFAULT '[]',
  tool_calls JSONB DEFAULT '[]',
  model TEXT,                       -- Model used (from model-proxy)
  status TEXT NOT NULL DEFAULT 'active', -- active, completed, abandoned
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE forge_ui.interview_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES forge_ui.workspaces(id),
  user_id TEXT NOT NULL,
  messages JSONB NOT NULL DEFAULT '[]',
  plan JSONB,                       -- Generated GOAL_PLAN
  status TEXT NOT NULL DEFAULT 'active', -- active, completed, abandoned
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

---

## 10. Collaboration Model

### Real-Time Co-Editing
- Monaco editor supports multi-cursor via Yjs or similar CRDT library
- Each user's cursor and selections are visible to others
- Changes are synced in real-time via WebSocket

### Session Visibility
- Each user's AI chat sessions are visible to all workspace members
- Sidebar shows: "Sarah is chatting with AI about API routes..."
- Members can open and read any session's history
- Only the session owner can send new messages in their session

### Live Presence
- WebSocket-based presence: who's online, which tab they're viewing
- Avatar indicators in the workspace header
- Terminal sharing: multiple users can view the same terminal

---

## 11. Implementation Phases

### Phase 1: Foundation
- [ ] Create `packages/forge-ui/` with Next.js 15
- [ ] OIDC auth flow (login/callback/session)
- [ ] Workspace CRUD (API routes + DB tables)
- [ ] Basic dashboard page (list workspaces, create button)
- [ ] K8s integration: create namespace, apply App CRD, spin up workspace container
- [ ] Dockerfile for forge-ui server
- [ ] Helm chart for forge-ui

### Phase 2: AI Engine
- [ ] AI chat system prompt with full platform context
- [ ] Integration with model-proxy for AI completions
- [ ] Streaming responses (SSE)
- [ ] Tool execution (file CRUD, CRD apply, deploy, compliance)
- [ ] Session management (create, list, history)
- [ ] Interview flow for workspace creation

### Phase 3: Workspace Experience
- [ ] Terminal integration (xterm.js → WebSocket → container PTY)
- [ ] File browser + Monaco editor for workspace files
- [ ] Real-time co-editing (Yjs/CRDT)
- [ ] Live presence indicators

### Phase 4: Visual Builders
- [ ] Pipeline designer (drag-and-drop stages)
- [ ] CRD form builder (App, ForgeDeployment, ModelRegistry, SecretRequest)
- [ ] One-click deploy from workspace
- [ ] Deployment history and rollback

### Phase 5: Collaboration & Compliance
- [ ] Member management (invite, roles)
- [ ] Session visibility across workspace members
- [ ] Compliance dashboard (NIST controls, SSP, drift)
- [ ] Audit log viewer
- [ ] Model management UI (registry, costs, usage)
- [ ] Admin view for platform deployers

### Phase 6: Polish & Deploy
- [ ] Ingress/TLS
- [ ] Resource limits and cleanup policies
- [ ] Performance optimization
- [ ] Security review

---

## 12. Dependencies

```json
{
  "next": "^15.0.0",
  "react": "^19.0.0",
  "@xterm/xterm": "^5.5.0",
  "@monaco-editor/react": "^4.6.0",
  "yjs": "^13.6.0",
  "y-monaco": "^0.1.5",
  "@forge/shared": "workspace:*",
  "pg": "^8.13.0",
  "jose": "^5.9.0",
  "tailwindcss": "^4.0.0",
  "lucide-react": "^0.400.0",
  "ws": "^8.18.0",
  "node-pty": "^1.0.0",
  "zod": "^3.23.0"
}
```

---

## 13. Workspace Container Image

```dockerfile
FROM node:22-slim AS workspace

RUN apt-get update && apt-get install -y \
    git \
    curl \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# Install pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate

# Install kubectl
RUN curl -LO "https://dl.k8s.io/release/$(curl -L -s https://dl.k8s.io/release/stable.txt)/bin/linux/amd64/kubectl" \
    && chmod +x kubectl && mv kubectl /usr/local/bin/

# WebSocket-to-PTY bridge
COPY workspace-bridge.js /app/bridge.js

WORKDIR /workspace
EXPOSE 8090

CMD ["node", "/app/bridge.js"]
```
