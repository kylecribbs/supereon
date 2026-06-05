# SecureAI Forge — Complete Polish Plan

> **Unified execution plan for a production-ready, user-facing AI development platform**
>
> **Version:** 1.0
> **Last updated:** 2026-05-26
> **Status:** Ready for execution

---

## Executive Summary

SecureAI Forge is a self-hosted AI application development platform for regulated environments. This plan addresses all gaps identified in the previous implementation and delivers a **polished, production-ready developer experience**.

**Key Problems Solved:**
- ❌ No user database → ✅ Local PostgreSQL users with email/password + optional OIDC SSO
- ❌ No role/permission assignment → ✅ Workspace-level roles (owner/editor/viewer) + platform admin
- ❌ Broken AI chat → ✅ OpenCode in workspace containers, preconfigured with workspace context
- ❌ No full IDE → ✅ VS Code in browser via code-server embedded in workspace view
- ❌ No git integration → ✅ Git backing store with friendly commit/rollback/versioning UI
- ❌ Single theme, poor colors → ✅ Dark/light mode with proper contrast throughout
- ❌ Dashboard does nothing → ✅ Platform command center with health, usage, compliance, deployments
- ❌ No navigation (back buttons) → ✅ Breadcrumbs, back navigation, improved sidebar
- ❌ No collaboration → ✅ Real-time multiplayer editing, presence, session visibility, live preview

**Timeline:** 24 weeks (6 months) total
**MVP Target:** Week 12 (end of Phase 3)
**Estimated Scope:** ~85,000 lines of new code

---

## Confirmed Architectural Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| **User Management** | Local PostgreSQL with email/password + optional OIDC SSO | Always accessible, enterprise SSO when needed |
| **Plan Scope** | Unified plan replacing GOAL_PLAN, UI-first | User-facing value before infra hardening |
| **AI Architecture** | OpenCode in workspace containers, preconfigured on boot | Full platform context, isolated per workspace |
| **IDE Experience** | Full VS Code via code-server embedded in workspace | Complete IDE, not just Monaco editor |
| **Git Integration** | Git as workspace backing store with friendly UI | Version control, rollback, branch management |
| **Permissions** | Workspace-level roles (owner/editor/viewer) + platform admin | Covers 90% of needs, simple to understand |
| **Dashboard** | Platform command center | Health, usage, compliance, deployments at a glance |
| **Priority Features** | AI Session Intelligence + Real-Time Collaboration | Makes AI actually useful for complex team work |

---

## Legend

| Symbol | Meaning |
|--------|---------|
| ✅ | Already implemented |
| 🔧 | Partially implemented — needs completion |
| 🔲 | Not started — full build required |

---

## Phase 1: Core Forge UI Foundation (Weeks 1-4)

**Goal:** Working Forge UI with real authentication, workspace management, and basic navigation.

### 1.1 — User Database & Authentication 🔲

**Priority: CRITICAL — blocks all other UI work**

#### 1.1.1 — Database Schema

**File:** `packages/forge-ui/db/migrations/002_users.sql`

```sql
CREATE TABLE forge_ui.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE forge_ui.sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES forge_ui.users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sessions_token ON forge_ui.sessions(token_hash);
CREATE INDEX idx_sessions_user ON forge_ui.sessions(user_id);
```

#### 1.1.2 — Auth Service

**File:** `packages/forge-ui/src/lib/auth.ts` (replace current)

Implement:
- `registerUser(email, password, name)` — bcrypt hash, validate email uniqueness
- `loginUser(email, password)` — compare hash, return user
- `createSession(user)` — generate token, store hash, set cookie
- `verifySession(token)` — validate token, return user or null
- `logoutUser(token)` — invalidate session
- `getCurrentUser()` — get user from session cookie

**Dependencies:** `bcryptjs`, `jose`

#### 1.1.3 — Auth UI Pages

**Files:** 
- `packages/forge-ui/src/app/(auth)/login/page.tsx`
- `packages/forge-ui/src/app/(auth)/register/page.tsx`
- `packages/forge-ui/src/app/(auth)/layout.tsx`

Implement:
- Login form with email/password
- Register form with email/password/name
- Password strength indicator (zxcvbn)
- Error handling (invalid credentials, duplicate email)
- Redirect to dashboard on success

**Verify:** Can register, login, logout, session persists across refresh

---

### 1.2 — Workspace Management UI 🔲

**Priority: HIGH — core user workflow**

#### 1.2.1 — Workspace Members Schema

**File:** `packages/forge-ui/db/migrations/004_workspace_members.sql`

```sql
ALTER TABLE forge_ui.workspace_members ADD COLUMN user_id UUID REFERENCES forge_ui.users(id);
-- Migrate existing owner_id data to user_id where applicable
```

#### 1.2.2 — Workspace CRUD API

**Files:**
- `packages/forge-ui/src/app/api/workspaces/route.ts`
- `packages/forge-ui/src/app/api/workspaces/[id]/route.ts`
- `packages/forge-ui/src/app/api/workspaces/[id]/start/route.ts`
- `packages/forge-ui/src/app/api/workspaces/[id]/stop/route.ts`
- `packages/forge-ui/src/app/api/workspaces/[id]/status/route.ts`

Implement:
- `GET /api/workspaces` — list user's workspaces (owner + member)
- `POST /api/workspaces` — create workspace
- `GET /api/workspaces/:id` — get workspace detail
- `PATCH /api/workspaces/:id` — update workspace
- `DELETE /api/workspaces/:id` — soft delete
- `POST /api/workspaces/:id/start` — start container
- `POST /api/workspaces/:id/stop` — stop container
- `GET /api/workspaces/:id/status` — get container status

#### 1.2.3 — Member Management API

**File:** `packages/forge-ui/src/app/api/workspaces/[id]/members/route.ts`

Implement:
- `GET /api/workspaces/:id/members` — list members
- `POST /api/workspaces/:id/members` — invite user by email
- `PATCH /api/workspaces/:id/members/:userId` — update role
- `DELETE /api/workspaces/:id/members/:userId` — remove member

#### 1.2.4 — Dashboard Page (Platform Command Center)

**File:** `packages/forge-ui/src/app/(dashboard)/page.tsx` (replace)

Implement sections:
1. **Welcome header** — user greeting, create workspace button
2. **Stats row** — total workspaces, active workspaces, recent deployments
3. **Platform health** — gateway-api, model-proxy, postgres status indicators
4. **Resource usage** — CPU, memory, storage across workspaces
5. **Workspace cards grid** — status, name, description, quick actions
6. **Recent activity feed** — deployments, compliance events, audit logs
7. **Compliance score overview** — overall platform compliance percentage

**Verify:** Dashboard loads with real data, all sections render

---

### 1.3 — Navigation & Layout Fixes 🔧

**Priority: HIGH — basic UX blockers**

#### 1.3.1 — Breadcrumbs Component

**File:** `packages/forge-ui/src/components/layout/breadcrumbs.tsx`

Implement:
- Parse current path into breadcrumb segments
- Link to parent paths
- Current page as non-clickable last item
- Responsive collapse for long paths

#### 1.3.2 — Header Updates

**File:** `packages/forge-ui/src/components/layout/header.tsx`

Implement:
- Back button (history.back())
- Breadcrumb integration
- Workspace switcher dropdown
- User menu with settings, logout

#### 1.3.3 — Sidebar Improvements

**File:** `packages/forge-ui/src/components/layout/sidebar.tsx` (update)

Implement:
- Workspace-specific navigation when inside workspace
- Collapsible workspace list
- Active session indicators
- Quick workspace switcher

**Verify:** Can navigate into workspace, see breadcrumbs, click back, switch workspaces

---

### 1.4 — Dark/Light Mode Theming 🔲

**Priority: MEDIUM — visual polish**

#### 1.4.1 — Theme System

**Files:**
- `packages/forge-ui/src/components/theme-provider.tsx`
- `packages/forge-ui/src/hooks/use-theme.ts`

Implement:
- Theme context (light, dark, system)
- Theme toggle component
- Persist preference in localStorage
- CSS variables for all colors

#### 1.4.2 — Color Scheme Fixes

**Files:** `packages/forge-ui/src/app/globals.css`, all components

Fix:
- Ensure WCAG AA contrast ratios in both themes
- Replace hardcoded colors with CSS variables
- Update shadcn/ui theme config
- Test all components in both themes

**Verify:** Toggle works, preference persists, all pages readable in both themes

---

### Phase 1 Exit Criteria

- [ ] Can register new account with email/password
- [ ] Can login/logout, session persists across refresh
- [ ] Dashboard shows workspace cards + platform health + resource usage + compliance
- [ ] Can create workspace, see it in list
- [ ] Can start/stop workspace, status updates in UI
- [ ] Can invite users to workspace, assign roles (owner/editor/viewer)
- [ ] Back button works, breadcrumbs show current path
- [ ] Dark/light mode toggle works, all pages readable in both themes
- [ ] No navigation dead-ends (can always return to dashboard)

---

## Phase 2: AI Session Intelligence (Weeks 5-8)

**Goal:** Powerful AI chat system with agent modes, context management, and autonomous task execution.

### 2.1 — OpenCode Integration 🔲

**Priority: CRITICAL — core AI functionality**

#### 2.1.1 — Workspace Agent Container Image

**File:** `packages/workspace-agent/Dockerfile`

```dockerfile
FROM node:22-slim

# Install workspace tools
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

# Install OpenCode
RUN npm install -g opencode

# Workspace bridge for terminal access
COPY bridge.js /app/bridge.js

WORKDIR /workspace
EXPOSE 8090

CMD ["node", "/app/bridge.js"]
```

#### 2.1.2 — OpenCode Configuration Injection

**File:** `packages/forge-ui/src/lib/workspace-config.ts`

Implement:
- Generate OpenCode config from workspace settings
- Inject model-proxy endpoint
- Inject API keys, enabled models
- Set platform context (CRD schemas, API reference, constraints)
- Write config to container on startup via Kubernetes ConfigMap

#### 2.1.3 — Chat UI Proxy to OpenCode

**File:** `packages/forge-ui/src/app/api/workspaces/[id]/opencode/route.ts` (update)

Implement:
- Proxy chat messages to OpenCode in workspace container
- Stream responses via SSE
- Handle connection errors, auto-reconnect
- Session management (create, list, history)

**Verify:** Container starts with OpenCode, can send message, get streaming response

---

### 2.2 — Agent Modes 🔲

**Priority: HIGH — makes AI useful for complex tasks**

#### 2.2.1 — Agent Mode System

**File:** `packages/forge-ui/src/lib/agents.ts`

```typescript
export type AgentMode = 'code' | 'ask' | 'plan' | 'debug';

export const agentModes: Record<AgentMode, {
  name: string;
  description: string;
  tools: string[];
  systemPrompt: string;
}> = {
  code: {
    name: 'Code',
    description: 'Full access to edit files, run commands, deploy',
    tools: ['read', 'write', 'edit', 'bash', 'deploy', 'glob', 'grep'],
    systemPrompt: 'You are a coding assistant with full capabilities...'
  },
  ask: {
    name: 'Ask',
    description: 'Read-only, answers questions without modifying code',
    tools: ['read', 'glob', 'grep', 'webfetch'],
    systemPrompt: 'You are a helpful assistant. Answer questions but do NOT modify files...'
  },
  plan: {
    name: 'Plan',
    description: 'Break down tasks into steps, no code changes',
    tools: ['read', 'todowrite', 'task', 'plan'],
    systemPrompt: 'You are a planning assistant. Break down tasks into clear steps...'
  },
  debug: {
    name: 'Debug',
    description: 'Focus on error analysis, log reading, fix suggestions',
    tools: ['read', 'bash', 'webfetch', 'glob', 'grep'],
    systemPrompt: 'You are a debugging assistant. Analyze errors and suggest fixes...'
  }
};
```

#### 2.2.2 — Agent Mode Selector UI

**File:** `packages/forge-ui/src/components/chat/agent-selector.tsx`

Implement:
- Dropdown to select agent mode
- Mode description tooltip
- Visual indicator of current mode
- Persist mode preference per session

#### 2.2.3 — Mode-Specific Tool Access

**File:** `packages/forge-ui/src/lib/ai-tools.ts` (update)

Implement tool gating based on current mode.

**Verify:** Can switch modes, each mode has correct tool access

---

### 2.3 — Smart Context 🔲

**Priority: HIGH — enables working with large codebases**

#### 2.3.1 — File Indexing

**File:** `packages/forge-ui/src/lib/file-index.ts`

Implement:
- Index all workspace files on load
- Extract file metadata (path, size, language, symbols)
- Update index on file changes
- Store in PostgreSQL for persistence

#### 2.3.2 — Auto-Context Selection

**File:** `packages/forge-ui/src/lib/smart-context.ts`

Implement:
- On each message: identify relevant files using embedding similarity
- Include top-N relevant files in chat context
- Track token budget
- Cache context selections

#### 2.3.3 — Manual Context Manager

**File:** `packages/forge-ui/src/components/chat/context-manager.tsx`

Implement:
- Show current context files
- Add/remove files manually
- Auto-include files (always in context)
- Token usage indicator

#### 2.3.4 — Context Mentions

**File:** `packages/forge-ui/src/components/chat/chat-input.tsx` (update)

Implement:
- `@file` — search and mention file
- `@folder` — mention all files in folder
- `@git-changes` — mention current git diff
- `@terminal` — mention recent terminal output

**Verify:** AI receives relevant files automatically, can manage context manually

---

### 2.4 — Checkpoints & Snapshots 🔲

**Priority: HIGH — version control for AI sessions**

#### 2.4.1 — Checkpoints Schema

**File:** `packages/forge-ui/db/migrations/005_checkpoints.sql`

```sql
CREATE TABLE forge_ui.checkpoints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
  session_id UUID,
  message_id UUID,
  git_commit_sha TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_checkpoints_workspace ON forge_ui.checkpoints(workspace_id);
CREATE INDEX idx_checkpoints_session ON forge_ui.checkpoints(session_id);
```

#### 2.4.2 — Checkpoint Creation

**File:** `packages/forge-ui/src/lib/checkpoints.ts`

Implement:
- Before AI makes changes: create git commit
- Store checkpoint metadata
- Revert: git reset + working tree restore
- List checkpoints for session

#### 2.4.3 — Checkpoint Timeline UI

**File:** `packages/forge-ui/src/components/chat/checkpoint-timeline.tsx`

Implement:
- Show checkpoint list in sidebar
- Click to preview state
- Revert button with confirmation
- Diff view between checkpoints

**Verify:** Checkpoints created automatically, can revert to any checkpoint

---

### 2.5 — Memory Bank 🔲

**Priority: MEDIUM — persist architectural decisions**

#### 2.5.1 — Memory Bank Schema

**File:** `packages/forge-ui/db/migrations/006_memory_bank.sql`

```sql
CREATE TABLE forge_ui.memory_bank (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  category TEXT NOT NULL, -- architecture, decisions, instructions, etc.
  created_by UUID REFERENCES forge_ui.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_memory_bank_workspace ON forge_ui.memory_bank(workspace_id);
```

#### 2.5.2 — Memory Bank Service

**File:** `packages/forge-ui/src/lib/memory-bank.ts`

Implement:
- CRUD operations for memory bank entries
- Auto-include in AI context
- Search/filter by category

#### 2.5.3 — Memory Bank UI

**File:** `packages/forge-ui/src/app/(dashboard)/workspaces/[id]/memory-bank/page.tsx`

Implement:
- List entries by category
- Add/edit/delete entries
- Search/filter
- Rich text editor for content

**Verify:** Can manage memory bank, AI receives entries in context

---

### 2.6 — Sub-Agent Spawning 🔲

**Priority: MEDIUM — parallel task execution**

#### 2.6.1 — Sub-Agent System

**File:** `packages/forge-ui/src/lib/sub-agents.ts`

Implement:
- Spawn sub-agent for specific tasks
- Parent monitors progress
- Isolated context + tools per sub-agent
- Results merge to parent conversation

#### 2.6.2 — Sub-Agent UI

**File:** `packages/forge-ui/src/components/chat/sub-agent-view.tsx`

Implement:
- Show active sub-agents in sidebar
- View progress
- Cancel sub-agent
- View results

**Verify:** Can spawn sub-agents, monitor progress, view results

---

### Phase 2 Exit Criteria

- [ ] OpenCode runs in workspace containers with correct config
- [ ] Can chat with AI, get streaming responses
- [ ] Agent modes work (Code, Ask, Plan, Debug) with correct tool access
- [ ] Smart Context auto-selects relevant files
- [ ] Can manually manage context, see token usage
- [ ] Context mentions (@file, @folder, @git-changes) work
- [ ] Checkpoints created automatically, can revert
- [ ] Memory bank persists and is included in AI context
- [ ] Can spawn sub-agents, monitor progress, view results

---

## Phase 3: Real-Time Collaboration (Weeks 9-12)

**Goal:** Multiplayer editing, team presence, and live app preview.

### 3.1 — Real-Time Co-Editing 🔲

**Priority: HIGH — team collaboration**

#### 3.1.1 — Yjs Integration

**File:** `packages/forge-ui/src/lib/collab.ts`

```typescript
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { MonacoBinding } from 'y-monaco';

export function createCollabProvider(
  workspaceId: string,
  fileId: string,
  editor: monaco.editor.IStandaloneCodeEditor
) {
  const doc = new Y.Doc();
  const provider = new WebsocketProvider(
    process.env.NEXT_PUBLIC_COLLAB_WS_URL!,
    `workspace-${workspaceId}-file-${fileId}`,
    doc
  );
  const type = doc.getText('monaco');
  const binding = new MonacoBinding(
    type,
    editor.getModel()!,
    new Set([editor]),
    provider.awareness
  );
  return { doc, provider, binding };
}
```

#### 3.1.2 — Collaboration WebSocket Server

**File:** `packages/forge-collab-server/src/index.ts` (new package)

Implement:
- WebSocket server for Yjs sync
- Room management per workspace/file
- Presence tracking
- Persistence layer for offline sync

#### 3.1.3 — Co-Editing UI

**File:** `packages/forge-ui/src/components/editor/collab-editor.tsx`

Implement:
- Monaco editor with Yjs binding
- Remote cursor rendering
- User color coding
- Connection status indicator

**Verify:** Multiple users can edit same file, changes sync in real-time

---

### 3.2 — Presence System 🔲

**Priority: MEDIUM — team awareness**

#### 3.2.1 — Presence Service

**File:** `packages/forge-ui/src/lib/presence.ts`

Implement:
- Track online users per workspace
- Heartbeat mechanism
- Activity status (active, idle, offline)
- Broadcast presence updates

#### 3.2.2 — Presence UI

**Files:**
- `packages/forge-ui/src/components/collab/presence-indicator.tsx`
- `packages/forge-ui/src/components/collab/user-avatar.tsx`

Implement:
- User avatars in header
- Online status indicators
- Current activity (viewing X, editing Y)
- Tooltip with user details

**Verify:** Can see who's online, where they're looking, what they're editing

---

### 3.3 — Session Visibility 🔲

**Priority: MEDIUM — transparency**

#### 3.3.1 — Sessions API

**File:** `packages/forge-ui/src/app/api/workspaces/[id]/sessions/route.ts`

Implement:
- `GET /api/workspaces/:id/sessions` — list all sessions
- `GET /api/workspaces/:id/sessions/:sid` — get session history
- `POST /api/workspaces/:id/sessions/:sid/join` — join session view

#### 3.3.2 — Sessions UI

**File:** `packages/forge-ui/src/app/(dashboard)/workspaces/[id]/sessions/page.tsx`

Implement:
- List all AI sessions
- Filter by user, status
- View session history (read-only for non-owners)
- See active sessions with live indicator

**Verify:** Can see all sessions, view history, see who's actively chatting

---

### 3.4 — Live App Preview 🔲

**Priority: HIGH — instant feedback**

#### 3.4.1 — Preview Server

**File:** `packages/forge-ui/src/lib/preview-server.ts`

Implement:
- Proxy to workspace container's dev server
- Auto-detect dev server port
- Hot reload support via WebSocket
- Multiple preview tabs

#### 3.4.2 — Live Preview UI

**File:** `packages/forge-ui/src/components/preview/live-preview.tsx`

Implement:
- Embedded iframe for preview
- Split view (code + preview side-by-side)
- URL bar for navigation
- Refresh button, external link button
- Device preview toggle (desktop/tablet/mobile)

#### 3.4.3 — Preview Layout

**File:** `packages/forge-ui/src/app/(dashboard)/workspaces/[id]/preview/page.tsx`

Implement:
- Full-page preview mode
- Toggle between split/full view
- Preview history

**Verify:** Preview renders correctly, hot reload works, split view available

---

### Phase 3 Exit Criteria

- [ ] Multiple users can edit same file simultaneously
- [ ] Cursors and selections visible to other users
- [ ] Can see who's online in workspace
- [ ] Can view all AI sessions, see active sessions
- [ ] Live app preview works, hot reload functions
- [ ] Split view (code + preview) available
- [ ] Device preview toggle works

---

## Phase 4: Git Integration (Weeks 13-15)

**Goal:** Friendly git UI for version control, commit, rollback.

### 4.1 — Git Backend for Workspaces 🔲

**Priority: HIGH — version control foundation**

#### 4.1.1 — Git Repository Initialization

**File:** `packages/forge-ui/src/lib/workspace-git.ts`

Implement:
- Initialize git repo on workspace creation
- Create initial commit with scaffold
- Auto-commit on AI changes (linked to checkpoints)
- Git history tracking

#### 4.1.2 — Container Git Pull on Deploy

**File:** `packages/workspace-agent/init.sh`

```bash
#!/bin/bash
set -e

cd /workspace

# Pull latest changes
git pull origin main || true

# Handle merge conflicts
if [ -f ".git/MERGE_HEAD" ]; then
  echo "MERGE_CONFLICT_DETECTED" > /tmp/git_status
  # Notify UI via WebSocket
fi

echo "GIT_SYNC_COMPLETE" > /tmp/git_status
```

#### 4.1.3 — Git Webhooks

**File:** `packages/forge-ui/src/app/api/workspaces/[id]/git/webhook/route.ts`

Implement:
- GitHub/GitLab webhook receiver
- Trigger container redeploy on push
- Status reporting back to Git provider

**Verify:** Every workspace has git repo, container pulls on deploy

---

### 4.2 — Git UI 🔲

**Priority: HIGH — user-facing git features**

#### 4.2.1 — Commit Dialog

**File:** `packages/forge-ui/src/components/git/commit-dialog.tsx`

Implement:
- Stage/unstage changes (interactive diff)
- Commit message input with validation
- Commit history view
- Diff view for staged changes

#### 4.2.2 — Version Timeline

**File:** `packages/forge-ui/src/components/git/version-timeline.tsx`

Implement:
- Visual timeline of commits
- Click commit to preview state
- Rollback to any version (with confirmation)
- Compare versions (side-by-side diff)

#### 4.2.3 — Branch Manager

**File:** `packages/forge-ui/src/components/git/branch-manager.tsx`

Implement:
- List all branches
- Create branch from current state
- Switch branch (with uncommitted changes warning)
- Merge branch (with conflict resolution UI)
- Delete branch

#### 4.2.4 — Git Status Indicator

**File:** `packages/forge-ui/src/components/git/git-status.tsx`

Implement:
- Show uncommitted changes count
- Ahead/behind remote indicator
- Sync button (pull/push)
- Branch name display

**Verify:** Can commit changes, view history, rollback, manage branches

---

### Phase 4 Exit Criteria

- [ ] Every workspace has git repo initialized
- [ ] Can commit changes with message
- [ ] Can view commit history/timeline
- [ ] Can rollback to any version
- [ ] Can create/switch/merge branches
- [ ] Container pulls latest code on deploy
- [ ] Git status visible in UI

---

## Phase 5: Backend Hardening (Weeks 16-20)

**Goal:** Production-ready backend with tests, persistence, and security.

### 5.1 — Tests for All TypeScript Packages 🔲

**Priority: HIGH — reliability foundation**

#### 5.1.1 — `@forge/shared` Tests

**Files:** `packages/shared/tests/**/*.test.ts`

Test:
- Validation functions (forge.yaml, model registry, policies)
- Utility functions (name sanitization, version comparison, hashing)
- Constants (controls, providers, roles, environments)

**Target:** >80% coverage

#### 5.1.2 — `@forge/model-proxy` Tests

**Files:** `packages/model-proxy/tests/**/*.test.ts`

Test:
- Provider adapters (OpenAI, Anthropic, Ollama, Bedrock)
- Middleware (rate limiter, guardrails, cost tracker, auth)
- Services (model registry, cache, audit log)
- Routes (chat completions, embeddings)

**Target:** >80% coverage

#### 5.1.3 — `@forge/gateway-api` Tests

**Files:** `packages/gateway-api/tests/**/*.test.ts`

Test:
- Middleware (auth, RBAC)
- Services (ABAC engine, deployment manager, access manager)
- Routes (deploy, access, promotion, compliance)
- Store (memory store, PostgreSQL store)

**Target:** >80% coverage

#### 5.1.4 — `@forge/cli` Tests

**Files:** `packages/cli/tests/**/*.test.ts`

Test:
- Commands (init, build, deploy, install, secrets, db, access, promote)
- Services (gateway client, auth, config, template)

**Target:** >70% coverage

#### 5.1.5 — `@forge/forge-ui` Tests

**Files:** `packages/forge-ui/tests/**/*.test.ts`

Test:
- Auth service
- API routes
- Components (critical paths)
- E2E flows (Playwright)

**Target:** >70% coverage

**Verify:** `pnpm test` passes across all packages

---

### 5.2 — PostgreSQL Persistence 🔲

**Priority: HIGH — data durability**

#### 5.2.1 — Model Proxy Persistence

**Files:**
- `packages/model-proxy/src/services/audit-log.ts` (update)
- `packages/model-proxy/src/middleware/cost-tracker.ts` (update)
- `packages/model-proxy/src/middleware/rate-limiter.ts` (update)
- `packages/model-proxy/src/services/cache.ts` (update)

Implement:
- Audit logs → `model_proxy_requests` table
- Cost tracking → `model_proxy_costs` table
- Rate limiter → optional `model_proxy_rate_limits` table
- Cache → optional `model_proxy_cache` table

#### 5.2.2 — Gateway API Persistence

**Files:**
- `packages/gateway-api/src/store/memory-store.ts` (update)
- `packages/gateway-api/src/store/postgres-store.ts` (new)

Implement:
- Deployments → `gateway_deployments` table
- Access requests → `gateway_access_requests` table
- Compliance data → `gateway_compliance` table

#### 5.2.3 — Forge UI Persistence

Already covered in earlier phases (users, sessions, workspaces, checkpoints, memory bank)

**Verify:** All data persists across service restarts

---

### 5.3 — Production Auth 🔲

**Priority: HIGH — security**

#### 5.3.1 — Model Proxy OIDC

**File:** `packages/model-proxy/src/middleware/auth.ts` (update)

Implement:
- JWKS fetching and caching
- JWT signature verification
- Expiration and audience validation
- Fallback to K8s SA token for in-cluster

#### 5.3.2 — Gateway API OIDC

**File:** `packages/gateway-api/src/middleware/auth.ts` (update)

Implement:
- Same pattern as model-proxy
- Extract claims: sub, groups, email, department, clearance, project, mfa_verified
- Map groups to RBAC roles

#### 5.3.3 — Forge UI OIDC SSO (Optional)

**File:** `packages/forge-ui/src/lib/oidc.ts` (new)

Implement:
- OIDC discovery
- Authorization code flow
- Token exchange
- Link OIDC sub to local user

**Verify:** Production mode validates real OIDC tokens

---

### 5.4 — Real Kubernetes Client 🔲

**Priority: HIGH — no more simulation**

#### 5.4.1 — K8s Client Setup

**File:** `packages/gateway-api/src/lib/k8s-client.ts` (new)

```typescript
import * as k8s from '@kubernetes/client-node';

export function createK8sClient() {
  const kc = new k8s.KubeConfig();
  kc.loadFromCluster(); // or loadFromDefault() for local dev
  return {
    custom: kc.makeApiClient(k8s.CustomObjectsApi),
    apps: kc.makeApiClient(k8s.AppsV1Api),
    core: kc.makeApiClient(k8s.CoreV1Api),
  };
}
```

#### 5.4.2 — Deployment Manager Update

**File:** `packages/gateway-api/src/services/deployment-manager.ts` (update)

Replace simulation with:
- Create ForgeDeployment CR via K8s API
- Watch CR status for phase transitions
- Handle K8s API errors gracefully

**Verify:** Deployments create real K8s resources

---

### Phase 5 Exit Criteria

- [ ] All TypeScript packages have >70% test coverage
- [ ] `pnpm test` passes across all packages
- [ ] All services persist state to PostgreSQL
- [ ] Production OIDC auth works in model-proxy and gateway-api
- [ ] Gateway API creates real K8s CRs (not simulated)

---

## Phase 6: Polish & Release (Weeks 21-24)

**Goal:** Polished UX, security review, release preparation.

### 6.1 — UI Polish 🔲

**Priority: MEDIUM — developer delight**

#### 6.1.1 — Beautiful Default Themes

**File:** `packages/forge-ui/src/lib/themes.ts` (new)

Implement:
- Multiple preset themes (beyond just dark/light)
- Theme preview in settings
- Import/export theme configs

#### 6.1.2 — Template Gallery

**File:** `packages/forge-ui/src/app/(dashboard)/workspaces/new/page.tsx` (update)

Implement:
- Template cards with preview images
- Filter by language, framework, use case
- One-click template selection
- Community templates (future)

#### 6.1.3 — AI Rules Files

**File:** `packages/forge-ui/src/app/(dashboard)/workspaces/[id]/rules/page.tsx` (new)

Implement:
- Edit `.forge/rules.md` via UI
- Template for common rules
- Preview how rules affect AI behavior

#### 6.1.4 — Diff Viewer for AI Changes

**File:** `packages/forge-ui/src/components/chat/diff-viewer.tsx` (new)

Implement:
- Side-by-side diff (before/after)
- Accept/reject individual changes
- Apply partial changes

#### 6.1.5 — Inline Autocomplete (Optional)

**File:** `packages/forge-ui/src/components/editor/autocomplete.ts` (new)

Implement:
- Ghost text suggestions
- Tab to accept
- Configurable trigger (always, manual, never)

**Verify:** UI feels polished, themes are beautiful, templates available

---

### 6.2 — Security Review 🔲

**Priority: HIGH — production readiness**

#### 6.2.1 — Dependency Audit

```bash
pnpm audit
go vuln check ./...
```

Fix all critical/high vulnerabilities.

#### 6.2.2 — Container Image Scans

```bash
trivy image forge-ui:latest
trivy image model-proxy:latest
trivy image gateway-api:latest
```

Fix all critical/high vulnerabilities.

#### 6.2.3 — Code Review Checklist

- [ ] No hardcoded secrets
- [ ] Input validation on all API endpoints
- [ ] SQL injection prevention (parameterized queries)
- [ ] XSS prevention (escape user input)
- [ ] CSRF protection
- [ ] Rate limiting on auth endpoints
- [ ] Audit logging for sensitive actions

#### 6.2.4 — Penetration Test Prep

Document:
- Attack surface (all endpoints, auth flows)
- Known limitations
- Mitigation strategies

**Verify:** Zero critical/high findings in all scans

---

### 6.3 — Release Preparation 🔲

**Priority: HIGH — ship ready**

#### 6.3.1 — Semantic Versioning

Ensure all packages follow semver:
- `@forge/shared@1.0.0`
- `@forge/cli@1.0.0`
- `@forge/model-proxy@1.0.0`
- `@forge/gateway-api@1.0.0`
- `@forge/forge-ui@1.0.0`

#### 6.3.2 — CHANGELOG Generation

**File:** `CHANGELOG.md` (root)

Generate from git history + changesets.

#### 6.3.3 — Release Workflow

**File:** `.github/workflows/release.yml`

Implement:
- Version bump on tag
- Changelog generation
- npm publish for all packages
- Container image build + push
- Helm chart update

#### 6.3.4 — Documentation

**Directory:** `docs/`

Create:
- Getting started guide
- Architecture overview
- API reference
- Deployment guide
- User guide (Forge UI)

**Verify:** Can bump version, generate changelog, create release

---

### Phase 6 Exit Criteria

- [ ] UI is polished with beautiful themes
- [ ] Template gallery available
- [ ] AI rules files editable via UI
- [ ] Diff viewer for AI changes works
- [ ] Security scan passes with zero critical/high
- [ ] CHANGELOG.md generated
- [ ] Release workflow functional
- [ ] Documentation complete
- [ ] Full platform deploys cleanly to production-grade cluster

---

## Build Order & Parallelization

```
Phase 1 (sequential, foundational):
├── 1.1 User Database & Auth (CRITICAL — blocks everything)
├── 1.2 Workspace Management (after 1.1)
├── 1.3 Navigation Fixes (parallel with 1.2)
└── 1.4 Dark/Light Mode (parallel with 1.2-1.3)

Phase 2 (can parallelize after 2.1):
├── 2.1 OpenCode Integration (CRITICAL — blocks AI chat)
├── 2.2 Agent Modes (after 2.1)
├── 2.3 Smart Context (parallel with 2.2)
├── 2.4 Checkpoints (parallel with 2.3)
├── 2.5 Memory Bank (parallel with 2.4)
└── 2.6 Sub-Agents (parallel with 2.5)

Phase 3 (can parallelize):
├── 3.1 Real-Time Co-Editing (needs collab server)
├── 3.2 Presence (parallel with 3.1)
├── 3.3 Session Visibility (parallel with 3.2)
└── 3.4 Live Preview (parallel with 3.3)

Phase 4 (sequential dependencies):
├── 4.1 Git Backend (blocks Git UI)
└── 4.2 Git UI (after 4.1)

Phase 5 (can parallelize across packages):
├── 5.1 Tests (4 parallel workstreams — shared, model-proxy, gateway-api, cli)
├── 5.2 Persistence (parallel with 5.1)
├── 5.3 Production Auth (parallel with 5.2)
└── 5.4 K8s Client (parallel with 5.3)

Phase 6 (sequential):
├── 6.1 UI Polish
├── 6.2 Security Review
└── 6.3 Release Prep
```

---

## Dependency Graph

```
@forge/shared ✅ ──→ @forge/forge-ui 🔲 ──→ (all UI features)
                   ──→ @forge/cli 🔧
                   ──→ @forge/model-proxy 🔧
                   ──→ @forge/gateway-api 🔧

Workspace Agent 🔲 (OpenCode integration)
Collab Server 🔲 (Yjs WebSocket server)
Helm Charts ✅ (need forge-ui chart, forge-collab chart)
```

---

## Risk Register

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| OpenCode integration complexity | High | High | Start minimal (chat only), iterate to full tool use |
| Real-time collaboration performance | Medium | High | Load test early (Week 9), optimize WebSocket handling |
| Git merge conflicts in workspace | Medium | Medium | Clear conflict resolution UI, auto-backup before merges |
| AI context size limits | High | Medium | Smart Context optimization, token budgeting, summarization |
| code-server resource usage | Medium | Medium | Resource limits, idle timeout (30 min), cleanup policies |
| Yjs conflict resolution edge cases | Low | High | Extensive testing, operational transform fallback |
| OIDC provider incompatibility | Medium | High | Abstract behind interface, test with Keycloak + Auth0 |

---

## Success Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| Time to first workspace | < 2 minutes | User registration → first workspace created |
| AI response latency (first token) | < 2 seconds | Message send → first token received |
| Collaboration sync latency | < 100ms | Edit made → visible to other users |
| Preview hot reload | < 1 second | File save → preview updated |
| Test coverage (all packages) | > 70% | `pnpm test --coverage` |
| Security scan | Zero critical/high | `pnpm audit`, Trivy scan |
| Dashboard load time | < 1 second | Navigation → full render |
| Workspace container startup | < 30 seconds | Start command → ready state |

---

## Appendix A: Competitive Feature Mapping

| Feature | Dyad | Kilo Code | Replit | Lovable | Bolt | SecureAI Forge |
|---------|------|-----------|--------|---------|------|----------------|
| Agent Modes (Code/Ask/Plan/Debug) | ✓ | ✓ | — | — | — | ✅ Phase 2.2 |
| Smart Context / auto-relevant files | ✓ | ✓ | — | — | — | ✅ Phase 2.3 |
| Checkpoints/snapshots | ✓ | ✓ | — | — | — | ✅ Phase 2.4 |
| Memory Bank (architectural decisions) | — | ✓ | — | — | — | ✅ Phase 2.5 |
| Sub-Agent spawning | — | ✓ | ✓ | — | — | ✅ Phase 2.6 |
| Real-time multiplayer editing | — | — | ✓ | — | — | ✅ Phase 3.1 |
| Live app preview | — | — | ✓ | ✓ | ✓ | ✅ Phase 3.4 |
| Git integration with friendly UI | ✓ | ✓ | ✓ | Basic | Basic | ✅ Phase 4 |
| Beautiful default themes | ✓ | — | — | ✓ | — | ✅ Phase 6.1 |
| Template gallery | — | — | — | ✓ | — | ✅ Phase 6.1 |
| AI rules file | ✓ | — | — | — | — | ✅ Phase 6.1 |
| Diff viewer for AI changes | — | ✓ | — | — | — | ✅ Phase 6.1 |
| Inline autocomplete | — | ✓ | — | — | — | ⏳ Phase 6.1 (optional) |
| Code review agent | — | ✓ | — | — | — | 🔮 Future |
| Self-hosted | ✓ | ✓ | — | — | — | ✅ Core design |
| Compliance automation | — | — | — | — | — | ✅ Platform feature |
| Audit logging | — | — | — | — | — | ✅ Platform feature |

---

## Appendix B: File Inventory (New/Modified)

### Phase 1: Core UI Foundation
- `packages/forge-ui/db/migrations/002_users.sql` (new)
- `packages/forge-ui/db/migrations/004_workspace_members.sql` (new)
- `packages/forge-ui/src/lib/auth.ts` (replace)
- `packages/forge-ui/src/app/(auth)/login/page.tsx` (new)
- `packages/forge-ui/src/app/(auth)/register/page.tsx` (new)
- `packages/forge-ui/src/app/(auth)/layout.tsx` (new)
- `packages/forge-ui/src/app/api/workspaces/route.ts` (update)
- `packages/forge-ui/src/app/api/workspaces/[id]/route.ts` (update)
- `packages/forge-ui/src/app/api/workspaces/[id]/members/route.ts` (new)
- `packages/forge-ui/src/app/(dashboard)/page.tsx` (replace)
- `packages/forge-ui/src/components/layout/breadcrumbs.tsx` (new)
- `packages/forge-ui/src/components/layout/header.tsx` (update)
- `packages/forge-ui/src/components/layout/sidebar.tsx` (update)
- `packages/forge-ui/src/components/theme-provider.tsx` (new)
- `packages/forge-ui/src/hooks/use-theme.ts` (new)
- `packages/forge-ui/src/app/globals.css` (update)

### Phase 2: AI Session Intelligence
- `packages/workspace-agent/Dockerfile` (new)
- `packages/workspace-agent/bridge.js` (new)
- `packages/forge-ui/src/lib/workspace-config.ts` (new)
- `packages/forge-ui/src/app/api/workspaces/[id]/opencode/route.ts` (update)
- `packages/forge-ui/src/lib/agents.ts` (new)
- `packages/forge-ui/src/components/chat/agent-selector.tsx` (new)
- `packages/forge-ui/src/lib/ai-tools.ts` (update)
- `packages/forge-ui/src/lib/file-index.ts` (new)
- `packages/forge-ui/src/lib/smart-context.ts` (new)
- `packages/forge-ui/src/components/chat/context-manager.tsx` (new)
- `packages/forge-ui/src/components/chat/chat-input.tsx` (update)
- `packages/forge-ui/db/migrations/005_checkpoints.sql` (new)
- `packages/forge-ui/src/lib/checkpoints.ts` (new)
- `packages/forge-ui/src/components/chat/checkpoint-timeline.tsx` (new)
- `packages/forge-ui/db/migrations/006_memory_bank.sql` (new)
- `packages/forge-ui/src/lib/memory-bank.ts` (new)
- `packages/forge-ui/src/app/(dashboard)/workspaces/[id]/memory-bank/page.tsx` (new)
- `packages/forge-ui/src/lib/sub-agents.ts` (new)
- `packages/forge-ui/src/components/chat/sub-agent-view.tsx` (new)

### Phase 3: Real-Time Collaboration
- `packages/forge-ui/src/lib/collab.ts` (new)
- `packages/forge-collab-server/src/index.ts` (new package)
- `packages/forge-collab-server/package.json` (new)
- `packages/forge-ui/src/components/editor/collab-editor.tsx` (new)
- `packages/forge-ui/src/lib/presence.ts` (new)
- `packages/forge-ui/src/components/collab/presence-indicator.tsx` (new)
- `packages/forge-ui/src/components/collab/user-avatar.tsx` (new)
- `packages/forge-ui/src/app/api/workspaces/[id]/sessions/route.ts` (new)
- `packages/forge-ui/src/app/(dashboard)/workspaces/[id]/sessions/page.tsx` (new)
- `packages/forge-ui/src/lib/preview-server.ts` (new)
- `packages/forge-ui/src/components/preview/live-preview.tsx` (new)
- `packages/forge-ui/src/app/(dashboard)/workspaces/[id]/preview/page.tsx` (new)

### Phase 4: Git Integration
- `packages/forge-ui/src/lib/workspace-git.ts` (new)
- `packages/workspace-agent/init.sh` (new)
- `packages/forge-ui/src/app/api/workspaces/[id]/git/webhook/route.ts` (new)
- `packages/forge-ui/src/components/git/commit-dialog.tsx` (new)
- `packages/forge-ui/src/components/git/version-timeline.tsx` (new)
- `packages/forge-ui/src/components/git/branch-manager.tsx` (new)
- `packages/forge-ui/src/components/git/git-status.tsx` (new)

### Phase 5: Backend Hardening
- `packages/shared/tests/**/*.test.ts` (new)
- `packages/model-proxy/tests/**/*.test.ts` (new)
- `packages/gateway-api/tests/**/*.test.ts` (new)
- `packages/cli/tests/**/*.test.ts` (new)
- `packages/forge-ui/tests/**/*.test.ts` (new)
- `packages/model-proxy/src/services/audit-log.ts` (update)
- `packages/model-proxy/src/middleware/cost-tracker.ts` (update)
- `packages/model-proxy/src/middleware/rate-limiter.ts` (update)
- `packages/model-proxy/src/services/cache.ts` (update)
- `packages/gateway-api/src/store/memory-store.ts` (update)
- `packages/gateway-api/src/store/postgres-store.ts` (new)
- `packages/model-proxy/src/middleware/auth.ts` (update)
- `packages/gateway-api/src/middleware/auth.ts` (update)
- `packages/forge-ui/src/lib/oidc.ts` (new)
- `packages/gateway-api/src/lib/k8s-client.ts` (new)
- `packages/gateway-api/src/services/deployment-manager.ts` (update)

### Phase 6: Polish & Release
- `packages/forge-ui/src/lib/themes.ts` (new)
- `packages/forge-ui/src/app/(dashboard)/workspaces/new/page.tsx` (update)
- `packages/forge-ui/src/app/(dashboard)/workspaces/[id]/rules/page.tsx` (new)
- `packages/forge-ui/src/components/chat/diff-viewer.tsx` (new)
- `packages/forge-ui/src/components/editor/autocomplete.ts` (new)
- `CHANGELOG.md` (new)
- `.github/workflows/release.yml` (new)
- `docs/**` (new)

---

## Appendix C: Database Schema Summary

### Existing Tables (Phase 1)
- `forge_ui.users` — user accounts
- `forge_ui.sessions` — auth sessions
- `forge_ui.workspaces` — workspace metadata
- `forge_ui.workspace_members` — workspace membership + roles
- `forge_ui.workspace_activity` — activity audit log
- `forge_ui.ai_sessions` — AI chat sessions
- `forge_ui.interview_sessions` — workspace creation interviews

### Phase 2 Tables
- `forge_ui.checkpoints` — git-based AI session checkpoints
- `forge_ui.memory_bank` — persistent architectural decisions

### Phase 3 Tables
- `forge_ui.presence` — real-time user presence (optional, can be in-memory)

### Phase 5 Tables (Other Packages)
- `model_proxy_requests` — AI request audit logs
- `model_proxy_costs` — cost tracking
- `model_proxy_rate_limits` — rate limit state (optional)
- `model_proxy_cache` — response cache (optional)
- `gateway_deployments` — deployment state
- `gateway_access_requests` — JIT access requests
- `gateway_compliance` — compliance check results

---

## Appendix D: Helm Charts Needed

### Existing Charts
- `charts/postgres/` ✅
- `charts/model-proxy/` ✅
- `charts/gateway-api/` ✅
- `charts/opa-policies/` ✅
- `charts/monitoring/` ✅
- `charts/dev-container/` ✅
- `charts/forge-platform/` ✅ (umbrella)

### New Charts Needed
- `charts/forge-ui/` 🔲 — Forge UI deployment
- `charts/forge-collab/` 🔲 — Collaboration WebSocket server
- `charts/workspace-agent/` 🔲 — Workspace agent container image

---

## Execution Notes

1. **Phase 1 is critical path** — do not skip auth/workspace foundation. Everything depends on this.

2. **OpenCode integration** — start with minimal chat-only integration in Week 5, iterate to full tool use by Week 8. Don't boil the ocean.

3. **Real-time collaboration** — load test the collab server early (Week 9-10). Don't wait until Phase 3 end to discover performance issues.

4. **Git integration** — design the conflict resolution UI carefully. This is where users will get stuck if not handled well.

5. **Tests** — write tests AS you build each feature, not after. Add to `pnpm test` incrementally.

6. **MVP definition** — End of Phase 3 (Week 12) means:
   - Users can register, login, create workspaces
   - AI chat works with agent modes and smart context
   - Multiple users can collaborate in real-time
   - Live app preview works
   - Checkpoints allow rollback
   - Backend is functional but not fully hardened

7. **Production readiness** — Phase 5-6 are what make this production-ready. Don't skip tests, persistence, or security review.

---

**Total estimated timeline:** 24 weeks (6 months)
**MVP target:** Week 12 (end of Phase 3)
**Production ready:** Week 24 (end of Phase 6)
