-- SecureAI Forge UI Scrum Board Schema — Idempotent Migration
-- Schema: forge_ui
--
-- Replaces the particle_plans/particle_steps system with a scrum-based
-- work management hierarchy: Epic → Story → Task.
--
-- This migration is idempotent — safe to run multiple times.

-- ── Epics ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS forge_ui.epics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
  session_id UUID REFERENCES forge_ui.ai_sessions(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'backlog',
  priority INT NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_by UUID REFERENCES forge_ui.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Stories ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS forge_ui.stories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  epic_id UUID NOT NULL REFERENCES forge_ui.epics(id) ON DELETE CASCADE,
  workspace_id UUID NOT NULL REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
  session_id UUID REFERENCES forge_ui.ai_sessions(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'backlog',
  priority INT NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0,
  agent_slug TEXT,
  agent_override TEXT,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_by UUID REFERENCES forge_ui.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Tasks ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS forge_ui.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id UUID NOT NULL REFERENCES forge_ui.stories(id) ON DELETE CASCADE,
  epic_id UUID NOT NULL REFERENCES forge_ui.epics(id) ON DELETE CASCADE,
  workspace_id UUID NOT NULL REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
  session_id UUID REFERENCES forge_ui.ai_sessions(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'backlog',
  priority INT NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0,
  agent_slug TEXT,
  agent_override TEXT,
  result_summary TEXT,
  file_changes JSONB NOT NULL DEFAULT '[]',
  output TEXT,
  metadata JSONB NOT NULL DEFAULT '{}',
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_by UUID REFERENCES forge_ui.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Task Dependencies ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS forge_ui.task_dependencies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES forge_ui.tasks(id) ON DELETE CASCADE,
  depends_on_task_id UUID NOT NULL REFERENCES forge_ui.tasks(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(task_id, depends_on_task_id)
);

-- ── Indexes (idempotent via IF NOT EXISTS) ───────────────────
CREATE INDEX IF NOT EXISTS idx_epics_workspace ON forge_ui.epics (workspace_id);
CREATE INDEX IF NOT EXISTS idx_epics_status ON forge_ui.epics (status);
CREATE INDEX IF NOT EXISTS idx_epics_session ON forge_ui.epics (session_id);
CREATE INDEX IF NOT EXISTS idx_stories_epic ON forge_ui.stories (epic_id);
CREATE INDEX IF NOT EXISTS idx_stories_workspace ON forge_ui.stories (workspace_id);
CREATE INDEX IF NOT EXISTS idx_stories_status ON forge_ui.stories (status);
CREATE INDEX IF NOT EXISTS idx_tasks_story ON forge_ui.tasks (story_id);
CREATE INDEX IF NOT EXISTS idx_tasks_epic ON forge_ui.tasks (epic_id);
CREATE INDEX IF NOT EXISTS idx_tasks_workspace ON forge_ui.tasks (workspace_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON forge_ui.tasks (status);
CREATE INDEX IF NOT EXISTS idx_tasks_sort ON forge_ui.tasks (story_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_task_deps_task ON forge_ui.task_dependencies (task_id);
CREATE INDEX IF NOT EXISTS idx_task_deps_depends ON forge_ui.task_dependencies (depends_on_task_id);
