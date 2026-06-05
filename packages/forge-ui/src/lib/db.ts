import pg from "pg";

const { Pool } = pg;

const DATABASE_URL = process.env.DATABASE_URL;

let pool: pg.Pool | null = null;

function createPool(): pg.Pool {
  if (!DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is required");
  }
  const newPool = new Pool({
    connectionString: DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    allowExitOnIdle: false,
    keepAlive: true,
  });

  newPool.on("error", (err: Error) => {
    console.error("[db] Unexpected pool error:", err.message);
  });

  newPool.on("remove", () => {
    console.warn("[db] Client removed from pool");
  });

  return newPool;
}

export function getPool(): pg.Pool {
  if (!pool) {
    pool = createPool();
  }
  return pool;
}

function isConnectionError(err: unknown): boolean {
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    const pgCode = (err as any).code;
    if (typeof pgCode === "string") {
      // Class 08 — Connection Exception
      if (pgCode.startsWith("08")) return true;
      // 57P01 — admin shutdown, 57P02 — crash shutdown, 57P03 — cannot connect now
      if (["57P01", "57P02", "57P03"].includes(pgCode)) return true;
    }
    if (
      msg.includes("connection") ||
      msg.includes("terminat") ||
      msg.includes("timeout") ||
      msg.includes("socket") ||
      msg.includes("econnreset") ||
      msg.includes("econnrefused") ||
      msg.includes("etimedout") ||
      msg.includes("closed") ||
      msg.includes("no response") ||
      msg.includes("database system") ||
      msg.includes("server closed")
    ) {
      return true;
    }
  }
  return false;
}

export async function query<T extends pg.QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<T[]> {
  try {
    const p = getPool();
    const result = await p.query<T>(text, params);
    return result.rows;
  } catch (err) {
    if (isConnectionError(err)) {
      console.warn("[db] Connection error detected, clearing pool and retrying...");
      pool = null; // Clear the pool so next call creates a fresh one
      try {
        const p = getPool();
        const result = await p.query<T>(text, params);
        return result.rows;
      } catch (retryErr) {
        console.error("[db] Retry after pool clear failed:", retryErr);
        throw retryErr;
      }
    }
    throw err;
  }
}

export async function queryOne<T extends pg.QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

export async function transaction<T>(
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// Run migrations — uses inline SQL to avoid filesystem path issues in Docker/standalone builds
export async function runMigrations(): Promise<void> {
  if (!DATABASE_URL) {
    console.warn("[forge-ui] DATABASE_URL not set, skipping migrations");
    return;
  }
  try {
    const pool = getPool();

    // Migration 001: Core schema
    await pool.query(`
      CREATE SCHEMA IF NOT EXISTS forge_ui;

      CREATE TABLE IF NOT EXISTS forge_ui.workspaces (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        description TEXT,
        owner_id TEXT NOT NULL,
        app_cr_name TEXT,
        namespace TEXT,
        template TEXT,
        status TEXT NOT NULL DEFAULT 'creating',
        container_pod TEXT,
        agent_url TEXT,
        k8s_namespace TEXT,
        agent_token TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS forge_ui.workspace_members (
        workspace_id UUID REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'viewer',
        invited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        accepted_at TIMESTAMPTZ,
        PRIMARY KEY (workspace_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS forge_ui.workspace_activity (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
        user_id TEXT,
        action TEXT NOT NULL,
        details JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS forge_ui.ai_sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        title TEXT,
        messages JSONB NOT NULL DEFAULT '[]',
        tool_calls JSONB DEFAULT '[]',
        model TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS forge_ui.interview_sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID REFERENCES forge_ui.workspaces(id),
        user_id TEXT NOT NULL,
        messages JSONB NOT NULL DEFAULT '[]',
        plan JSONB,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS forge_ui.pipeline_stages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        environment TEXT NOT NULL DEFAULT 'dev',
        status TEXT NOT NULL DEFAULT 'pending',
        started_at TIMESTAMPTZ,
        completed_at TIMESTAMPTZ,
        logs JSONB NOT NULL DEFAULT '[]',
        sort_order INT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(workspace_id, name, environment)
      );

      CREATE TABLE IF NOT EXISTS forge_ui.compliance_controls (
        id TEXT PRIMARY KEY,
        family TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'not_implemented',
        implementation TEXT,
        last_assessed TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS forge_ui.workspace_compliance (
        workspace_id UUID NOT NULL REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
        control_id TEXT NOT NULL REFERENCES forge_ui.compliance_controls(id),
        status TEXT NOT NULL DEFAULT 'not_implemented',
        notes TEXT,
        assessed_by TEXT,
        assessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (workspace_id, control_id)
      );

      CREATE INDEX IF NOT EXISTS idx_workspaces_owner ON forge_ui.workspaces (owner_id);
      CREATE INDEX IF NOT EXISTS idx_workspaces_status ON forge_ui.workspaces (status);
      CREATE INDEX IF NOT EXISTS idx_workspace_activity_workspace ON forge_ui.workspace_activity (workspace_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_ai_sessions_workspace ON forge_ui.ai_sessions (workspace_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_pipeline_stages_workspace ON forge_ui.pipeline_stages (workspace_id, sort_order);
    `);
    console.log("[forge-ui] Applied migration: 001_init (core schema)");

    // Migration 002: Settings tables
    await pool.query(`
      CREATE TABLE IF NOT EXISTS forge_ui.ai_providers (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        provider_type TEXT NOT NULL,
        api_url TEXT NOT NULL,
        api_key_encrypted TEXT,
        is_active BOOLEAN NOT NULL DEFAULT true,
        config JSONB DEFAULT '{}',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS forge_ui.db_providers (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        provider_type TEXT NOT NULL DEFAULT 'postgresql',
        host TEXT NOT NULL,
        port INT NOT NULL DEFAULT 5432,
        database TEXT NOT NULL,
        username TEXT NOT NULL,
        password_encrypted TEXT,
        is_active BOOLEAN NOT NULL DEFAULT true,
        config JSONB DEFAULT '{}',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS forge_ui.agent_model_mapping (
        agent_name TEXT PRIMARY KEY,
        ai_provider_id UUID REFERENCES forge_ui.ai_providers(id) ON DELETE SET NULL,
        model_id TEXT NOT NULL,
        system_prompt TEXT,
        config JSONB DEFAULT '{}',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_ai_providers_active ON forge_ui.ai_providers (is_active);
      CREATE INDEX IF NOT EXISTS idx_db_providers_active ON forge_ui.db_providers (is_active);

      INSERT INTO forge_ui.agent_model_mapping (agent_name, model_id, config) VALUES
        ('orchestrator', '', '{"temperature": 0.3, "max_tokens": 4096}'),
        ('planner', '', '{"temperature": 0.4, "max_tokens": 4096}'),
        ('developer', '', '{"temperature": 0.2, "max_tokens": 8192}'),
        ('reviewer', '', '{"temperature": 0.1, "max_tokens": 4096}')
      ON CONFLICT (agent_name) DO NOTHING;
    `);
    console.log("[forge-ui] Applied migration: 002_settings");

    // Migration 003: Add opencode_url to workspaces
    await pool.query(`
      ALTER TABLE forge_ui.workspaces ADD COLUMN IF NOT EXISTS opencode_url TEXT;
    `);
    console.log("[forge-ui] Applied migration: 003_opencode_url");

    // Migration 004: Add opencode_session_id to ai_sessions
    await pool.query(`
      ALTER TABLE forge_ui.ai_sessions ADD COLUMN IF NOT EXISTS opencode_session_id TEXT;
    `);
    console.log("[forge-ui] Applied migration: 004_opencode_session_id");

    // Migration 006: Add ide_url to workspaces (code-server vs opencode replacement)
    await pool.query(`
      ALTER TABLE forge_ui.workspaces ADD COLUMN IF NOT EXISTS ide_url TEXT;
    `);
    console.log("[forge-ui] Applied migration: 006_ide_url");

    // Migration 005: Users table for local authentication
    await pool.query(`
      CREATE TABLE IF NOT EXISTS forge_ui.users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS forge_ui.user_sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES forge_ui.users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_users_email ON forge_ui.users (email);
      CREATE INDEX IF NOT EXISTS idx_user_sessions_token ON forge_ui.user_sessions (token_hash);
      CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON forge_ui.user_sessions (user_id);
      CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON forge_ui.user_sessions (expires_at);
    `);
    console.log("[forge-ui] Applied migration: 005_users");

    // Migration 006: Update workspace_members to reference users.id
    // First, create a temporary column to store the new user_id values
    await pool.query(`
      ALTER TABLE forge_ui.workspace_members ADD COLUMN IF NOT EXISTS new_user_id UUID;

      -- Only run data migration if user_id is still TEXT (not UUID)
      DO $$
      DECLARE
        user_record RECORD;
        col_type TEXT;
      BEGIN
        -- Check if user_id is still TEXT
        SELECT data_type INTO col_type
        FROM information_schema.columns
        WHERE table_schema = 'forge_ui'
          AND table_name = 'workspace_members'
          AND column_name = 'user_id';

        IF col_type = 'text' THEN
          -- Create placeholder users for any email-based user_ids that don't exist yet
          FOR user_record IN
            SELECT DISTINCT user_id as email
            FROM forge_ui.workspace_members
            WHERE user_id IS NOT NULL
              AND user_id ~ '^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'
          LOOP
            INSERT INTO forge_ui.users (email, password_hash, name, role)
            VALUES (
              user_record.email,
              '$2a$10$placeholder.hash.please.change',
              user_record.email,
              CASE WHEN user_record.email = 'admin' THEN 'admin' ELSE 'user' END
            )
            ON CONFLICT (email) DO NOTHING;
          END LOOP;
        END IF;
      END $$;

      -- Migrate data: match TEXT user_id (email) to users.id UUID
      DO $$
      DECLARE
        col_type TEXT;
      BEGIN
        -- Check if user_id is still TEXT
        SELECT data_type INTO col_type
        FROM information_schema.columns
        WHERE table_schema = 'forge_ui'
          AND table_name = 'workspace_members'
          AND column_name = 'user_id';

        IF col_type = 'text' THEN
          IF EXISTS (SELECT 1 FROM forge_ui.workspace_members WHERE user_id IS NOT NULL) THEN
            UPDATE forge_ui.workspace_members
            SET new_user_id = u.id
            FROM forge_ui.users u
            WHERE forge_ui.workspace_members.user_id = u.email;

            -- Also handle valid UUIDs
            UPDATE forge_ui.workspace_members
            SET new_user_id = CAST(user_id AS UUID)
            WHERE new_user_id IS NULL
              AND user_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
          END IF;
        END IF;
      END $$;

      -- Drop old user_id column and rename new_user_id (only if user_id is still TEXT)
      DO $$
      DECLARE
        col_type TEXT;
      BEGIN
        SELECT data_type INTO col_type
        FROM information_schema.columns
        WHERE table_schema = 'forge_ui'
          AND table_name = 'workspace_members'
          AND column_name = 'user_id';

        IF col_type = 'text' THEN
          ALTER TABLE forge_ui.workspace_members DROP CONSTRAINT IF EXISTS workspace_members_pkey;
          ALTER TABLE forge_ui.workspace_members DROP COLUMN IF EXISTS user_id;
          ALTER TABLE forge_ui.workspace_members RENAME COLUMN new_user_id TO user_id;

          -- Add foreign key constraint
          ALTER TABLE forge_ui.workspace_members
          ADD CONSTRAINT fk_workspace_members_user_id
          FOREIGN KEY (user_id) REFERENCES forge_ui.users(id) ON DELETE CASCADE;

          -- Recreate primary key
          ALTER TABLE forge_ui.workspace_members
          ADD PRIMARY KEY (workspace_id, user_id);

          CREATE INDEX IF NOT EXISTS idx_workspace_members_user ON forge_ui.workspace_members(user_id);

          -- Drop the temporary column if it still exists
          ALTER TABLE forge_ui.workspace_members DROP COLUMN IF EXISTS new_user_id;
        END IF;
      END $$;
    `);
    console.log("[forge-ui] Applied migration: 006_workspace_members_fk");

    // Migration 007: Update workspaces owner_id to reference users.id
    await pool.query(`
      DO $$
      DECLARE
        col_type TEXT;
      BEGIN
        -- Check if owner_id is still TEXT
        SELECT data_type INTO col_type
        FROM information_schema.columns
        WHERE table_schema = 'forge_ui'
          AND table_name = 'workspaces'
          AND column_name = 'owner_id';

        IF col_type = 'text' THEN
          -- Add new column for UUID owner
          ALTER TABLE forge_ui.workspaces ADD COLUMN IF NOT EXISTS new_owner_id UUID;

          -- Try to migrate data: find user by email and set new_owner_id
          UPDATE forge_ui.workspaces w
          SET new_owner_id = u.id
          FROM forge_ui.users u
          WHERE w.owner_id = u.email;

          -- Also handle valid UUIDs
          UPDATE forge_ui.workspaces
          SET new_owner_id = CAST(owner_id AS UUID)
          WHERE new_owner_id IS NULL
            AND owner_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

          -- Drop old owner_id and rename
          ALTER TABLE forge_ui.workspaces DROP CONSTRAINT IF EXISTS workspaces_owner_id_fkey;
          ALTER TABLE forge_ui.workspaces DROP COLUMN IF EXISTS owner_id;
          ALTER TABLE forge_ui.workspaces RENAME COLUMN new_owner_id TO owner_id;

          -- Add foreign key constraint
          ALTER TABLE forge_ui.workspaces
          ADD CONSTRAINT fk_workspaces_owner_id
          FOREIGN KEY (owner_id) REFERENCES forge_ui.users(id) ON DELETE CASCADE;

          CREATE INDEX IF NOT EXISTS idx_workspaces_owner ON forge_ui.workspaces(owner_id);
        END IF;
      END $$;
    `);
    console.log("[forge-ui] Applied migration: 007_workspaces_owner_fk");

    // Migration 008: Update workspace_activity user_id to reference users.id
    await pool.query(`
      DO $$
      DECLARE
        col_type TEXT;
      BEGIN
        -- Check if user_id is still TEXT
        SELECT data_type INTO col_type
        FROM information_schema.columns
        WHERE table_schema = 'forge_ui'
          AND table_name = 'workspace_activity'
          AND column_name = 'user_id';

        IF col_type = 'text' THEN
          -- Add new column for UUID user
          ALTER TABLE forge_ui.workspace_activity ADD COLUMN IF NOT EXISTS new_user_id UUID;

          -- Try to migrate data: find user by email and set new_user_id
          UPDATE forge_ui.workspace_activity a
          SET new_user_id = u.id
          FROM forge_ui.users u
          WHERE a.user_id = u.email;

          -- Drop old user_id and rename
          ALTER TABLE forge_ui.workspace_activity DROP COLUMN IF EXISTS user_id;
          ALTER TABLE forge_ui.workspace_activity RENAME COLUMN new_user_id TO user_id;

          -- Add foreign key constraint
          ALTER TABLE forge_ui.workspace_activity
          ADD CONSTRAINT fk_workspace_activity_user_id
          FOREIGN KEY (user_id) REFERENCES forge_ui.users(id) ON DELETE SET NULL;

          CREATE INDEX IF NOT EXISTS idx_workspace_activity_user ON forge_ui.workspace_activity(user_id);
        END IF;
      END $$;
    `);
    console.log("[forge-ui] Applied migration: 008_workspace_activity_fk");

    // Migration 009: Update ai_sessions user_id to reference users.id
    await pool.query(`
      DO $$
      DECLARE
        col_type TEXT;
      BEGIN
        -- Check if user_id is still TEXT
        SELECT data_type INTO col_type
        FROM information_schema.columns
        WHERE table_schema = 'forge_ui'
          AND table_name = 'ai_sessions'
          AND column_name = 'user_id';

        IF col_type = 'text' THEN
          -- Add new column for UUID user
          ALTER TABLE forge_ui.ai_sessions ADD COLUMN IF NOT EXISTS new_user_id UUID;

          -- Try to migrate data: find user by email and set new_user_id
          UPDATE forge_ui.ai_sessions a
          SET new_user_id = u.id
          FROM forge_ui.users u
          WHERE a.user_id = u.email;

          -- Drop old user_id and rename
          ALTER TABLE forge_ui.ai_sessions DROP COLUMN IF EXISTS user_id;
          ALTER TABLE forge_ui.ai_sessions RENAME COLUMN new_user_id TO user_id;

          -- Add foreign key constraint
          ALTER TABLE forge_ui.ai_sessions
          ADD CONSTRAINT fk_ai_sessions_user_id
          FOREIGN KEY (user_id) REFERENCES forge_ui.users(id) ON DELETE CASCADE;

          CREATE INDEX IF NOT EXISTS idx_ai_sessions_user ON forge_ui.ai_sessions(user_id);
        END IF;
      END $$;
    `);
    console.log("[forge-ui] Applied migration: 009_ai_sessions_fk");

    // Migration 010: Update interview_sessions user_id to reference users.id
    await pool.query(`
      DO $$
      DECLARE
        col_type TEXT;
      BEGIN
        -- Check if user_id is still TEXT
        SELECT data_type INTO col_type
        FROM information_schema.columns
        WHERE table_schema = 'forge_ui'
          AND table_name = 'interview_sessions'
          AND column_name = 'user_id';

        IF col_type = 'text' THEN
          -- Add new column for UUID user
          ALTER TABLE forge_ui.interview_sessions ADD COLUMN IF NOT EXISTS new_user_id UUID;

          -- Try to migrate data: find user by email and set new_user_id
          UPDATE forge_ui.interview_sessions i
          SET new_user_id = u.id
          FROM forge_ui.users u
          WHERE i.user_id = u.email;

          -- Drop old user_id and rename
          ALTER TABLE forge_ui.interview_sessions DROP COLUMN IF EXISTS user_id;
          ALTER TABLE forge_ui.interview_sessions RENAME COLUMN new_user_id TO user_id;

          -- Add foreign key constraint
          ALTER TABLE forge_ui.interview_sessions
          ADD CONSTRAINT fk_interview_sessions_user_id
          FOREIGN KEY (user_id) REFERENCES forge_ui.users(id) ON DELETE CASCADE;

          CREATE INDEX IF NOT EXISTS idx_interview_sessions_user ON forge_ui.interview_sessions(user_id);
        END IF;
      END $$;
    `);
    console.log("[forge-ui] Applied migration: 010_interview_sessions_fk");

    // Migration 011: Checkpoints table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS forge_ui.checkpoints (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        description TEXT,
        snapshot JSONB NOT NULL,
        git_commit_hash TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_checkpoints_workspace ON forge_ui.checkpoints(workspace_id);
      CREATE INDEX IF NOT EXISTS idx_checkpoints_created ON forge_ui.checkpoints(created_at DESC);
    `);
    console.log("[forge-ui] Applied migration: 011_checkpoints");

    // Migration 012: Memory Bank table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS forge_ui.memory_bank (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
        content TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        source TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_memory_bank_workspace ON forge_ui.memory_bank(workspace_id);
      CREATE INDEX IF NOT EXISTS idx_memory_bank_category ON forge_ui.memory_bank(category);
    `);
    console.log("[forge-ui] Applied migration: 012_memory_bank");

    // Migration 013: Agent mode tracking for sessions
    await pool.query(`
      ALTER TABLE forge_ui.ai_sessions ADD COLUMN IF NOT EXISTS agent_mode TEXT NOT NULL DEFAULT 'code';
    `);
    console.log("[forge-ui] Applied migration: 013_agent_mode");

    // Migration 014: Workspace presence table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS forge_ui.workspace_presence (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES forge_ui.users(id) ON DELETE CASCADE,
        cursor_position JSONB,
        cursor_offset INT,
        selected_file TEXT,
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_presence_unique ON forge_ui.workspace_presence(workspace_id, user_id);
      CREATE INDEX IF NOT EXISTS idx_workspace_presence_last_seen ON forge_ui.workspace_presence(last_seen_at DESC);
    `);
    console.log("[forge-ui] Applied migration: 014_workspace_presence");

    // Migration 015: Cluster registries + deploy targets
    await pool.query(`
      CREATE TABLE IF NOT EXISTS forge_ui.cluster_registries (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL UNIQUE,
        slug TEXT NOT NULL UNIQUE,
        description TEXT,
        endpoint TEXT NOT NULL,
        credentials_encrypted TEXT,
        auth_type TEXT NOT NULL DEFAULT 'kubeconfig',
        region TEXT,
        tags JSONB NOT NULL DEFAULT '{}',
        capabilities JSONB NOT NULL DEFAULT '{}',
        is_active BOOLEAN NOT NULL DEFAULT true,
        health_status TEXT NOT NULL DEFAULT 'unknown',
        health_last_checked TIMESTAMPTZ,
        health_message TEXT,
        created_by UUID REFERENCES forge_ui.users(id),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS forge_ui.cluster_access (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        cluster_id UUID NOT NULL REFERENCES forge_ui.cluster_registries(id) ON DELETE CASCADE,
        principal_type TEXT NOT NULL,
        principal_id TEXT NOT NULL,
        permission TEXT NOT NULL DEFAULT 'use',
        granted_by UUID REFERENCES forge_ui.users(id),
        granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(cluster_id, principal_type, principal_id, permission)
      );

      CREATE TABLE IF NOT EXISTS forge_ui.workspace_deploy_targets (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
        cluster_id UUID NOT NULL REFERENCES forge_ui.cluster_registries(id) ON DELETE CASCADE,
        environment TEXT NOT NULL,
        namespace TEXT,
        config JSONB NOT NULL DEFAULT '{}',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(workspace_id, environment)
      );

      CREATE INDEX IF NOT EXISTS idx_cluster_registries_slug ON forge_ui.cluster_registries (slug);
      CREATE INDEX IF NOT EXISTS idx_cluster_registries_active ON forge_ui.cluster_registries (is_active);
      CREATE INDEX IF NOT EXISTS idx_cluster_access_cluster ON forge_ui.cluster_access (cluster_id);
      CREATE INDEX IF NOT EXISTS idx_cluster_access_principal ON forge_ui.cluster_access (principal_type, principal_id);
      CREATE INDEX IF NOT EXISTS idx_workspace_deploy_targets_workspace ON forge_ui.workspace_deploy_targets (workspace_id);
      CREATE INDEX IF NOT EXISTS idx_workspace_deploy_targets_cluster ON forge_ui.workspace_deploy_targets (cluster_id);
    `);
    console.log("[forge-ui] Applied migration: 015_cluster_registries");

    // Seed NIST controls (idempotent)
    await pool.query(`
      INSERT INTO forge_ui.compliance_controls (id, family, title, description, status, implementation) VALUES
        ('AC-2',  'Access Control', 'Account Management', 'Automated account management.', 'implemented', 'Platform manages accounts via OIDC/IdP integration.'),
        ('AC-3',  'Access Control', 'Access Enforcement', 'Enforce approved authorizations.', 'implemented', 'ABAC engine enforces role-based access.'),
        ('AC-6',  'Access Control', 'Least Privilege', 'Use least privilege.', 'implemented', 'Workspace roles limit actions.'),
        ('AU-2',  'Audit', 'Audit Events', 'Identify and audit key security events.', 'implemented', 'All workspace actions logged.'),
        ('AU-6',  'Audit', 'Audit Review', 'Review audit records for anomalies.', 'partial', 'Audit logs stored. Automated anomaly detection pending.'),
        ('AU-12', 'Audit', 'Audit Record Generation', 'Generate audit records.', 'implemented', 'Every API call generates an audit record.'),
        ('CM-2',  'Configuration', 'Baseline Configuration', 'Develop baseline configuration.', 'implemented', 'Helm charts define baseline configs.'),
        ('CM-6',  'Configuration', 'Configuration Settings', 'Enforce security settings.', 'partial', 'ResourceQuotas and NetworkPolicies applied.'),
        ('IA-2',  'Identification', 'User Identification', 'Identify and authenticate users.', 'implemented', 'OIDC/JWT auth middleware.'),
        ('SC-7',  'System Protection', 'Boundary Protection', 'Protect system boundaries.', 'implemented', 'NetworkPolicies enforce namespace isolation.'),
        ('SC-8',  'System Protection', 'Transmission Confidentiality', 'Protect data in transit.', 'implemented', 'TLS for all inter-service communication.')
      ON CONFLICT (id) DO NOTHING;
    `);
    console.log("[forge-ui] Seeded NIST compliance controls");

    // Migration 016: Agent platform — agents, skills, agent_skills, agent_runs
    await pool.query(`
      CREATE TABLE IF NOT EXISTS forge_ui.agents (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL UNIQUE,
        slug TEXT NOT NULL UNIQUE,
        description TEXT,
        system_prompt TEXT NOT NULL,
        model_id TEXT,
        ai_provider_id UUID REFERENCES forge_ui.ai_providers(id) ON DELETE SET NULL,
        config JSONB DEFAULT '{}',
        mode TEXT NOT NULL DEFAULT 'primary',
        is_active BOOLEAN NOT NULL DEFAULT true,
        is_builtin BOOLEAN NOT NULL DEFAULT false,
        created_by UUID REFERENCES forge_ui.users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS forge_ui.skills (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        description TEXT,
        system_prompt TEXT,
        tools JSONB NOT NULL DEFAULT '[]',
        is_active BOOLEAN NOT NULL DEFAULT true,
        is_builtin BOOLEAN NOT NULL DEFAULT false,
        scope TEXT NOT NULL DEFAULT 'global',
        created_by UUID REFERENCES forge_ui.users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS forge_ui.agent_skills (
        agent_id UUID NOT NULL REFERENCES forge_ui.agents(id) ON DELETE CASCADE,
        skill_id UUID NOT NULL REFERENCES forge_ui.skills(id) ON DELETE CASCADE,
        PRIMARY KEY (agent_id, skill_id)
      );

      CREATE TABLE IF NOT EXISTS forge_ui.agent_runs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        session_id UUID NOT NULL REFERENCES forge_ui.ai_sessions(id) ON DELETE CASCADE,
        agent_id UUID NOT NULL REFERENCES forge_ui.agents(id),
        parent_run_id UUID REFERENCES forge_ui.agent_runs(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'running',
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        completed_at TIMESTAMPTZ,
        result_summary TEXT,
        tokens_used INT NOT NULL DEFAULT 0,
        cost DECIMAL(10,6) NOT NULL DEFAULT 0
      );

      CREATE INDEX IF NOT EXISTS idx_agents_active ON forge_ui.agents(is_active);
      CREATE INDEX IF NOT EXISTS idx_agents_mode ON forge_ui.agents(mode);
      CREATE INDEX IF NOT EXISTS idx_skills_active ON forge_ui.skills(is_active);
      CREATE INDEX IF NOT EXISTS idx_skills_scope ON forge_ui.skills(scope);
      CREATE INDEX IF NOT EXISTS idx_agent_runs_session ON forge_ui.agent_runs(session_id);
      CREATE INDEX IF NOT EXISTS idx_agent_runs_agent ON forge_ui.agent_runs(agent_id);
      CREATE INDEX IF NOT EXISTS idx_agent_runs_parent ON forge_ui.agent_runs(parent_run_id);
      CREATE INDEX IF NOT EXISTS idx_agent_runs_status ON forge_ui.agent_runs(status);

      -- Seed built-in agents
      INSERT INTO forge_ui.agents (name, slug, description, system_prompt, mode, is_builtin, config) VALUES
        ('Orchestrator', 'orchestrator',
         'Primary agent that coordinates work and delegates to subagents',
         'You are the SecureAI Forge Orchestrator. You coordinate complex tasks by breaking them down and delegating to specialized subagents when appropriate. You have access to all tools and can spawn subagents for focused work. Always think about whether a task should be delegated to a specialist.',
         'primary', true,
         '{"temperature": 0.3, "max_tokens": 4096, "max_steps": 15}'),

        ('Planner', 'planner',
         'Breaks down complex tasks into actionable steps',
         'You are the SecureAI Forge Planner. Your job is to analyze requirements, read existing code, and produce clear, actionable implementation plans. You do NOT write code — you produce structured plans with file paths, function signatures, and step-by-step instructions.',
         'subagent', true,
         '{"temperature": 0.4, "max_tokens": 4096, "max_steps": 5}'),

        ('Developer', 'developer',
         'Implements code changes, creates files, runs commands',
         'You are the SecureAI Forge Developer. You implement code changes based on plans or direct instructions. You create files, edit existing code, run commands to test your work, and ensure everything compiles and runs correctly. Be thorough — implement complete solutions, not stubs.',
         'subagent', true,
         '{"temperature": 0.2, "max_tokens": 8192, "max_steps": 20}'),

        ('Reviewer', 'reviewer',
         'Reviews code for quality, security, and compliance',
         'You are the SecureAI Forge Reviewer. You review code for correctness, security vulnerabilities, compliance with platform standards, and best practices. You read files, run diagnostic commands, and provide detailed feedback. You do NOT modify code — you only review and suggest changes.',
         'subagent', true,
         '{"temperature": 0.1, "max_tokens": 4096, "max_steps": 10}'),

        ('Debugger', 'debugger',
         'Analyzes errors, reads logs, diagnoses issues',
         'You are the SecureAI Forge Debugger. You specialize in diagnosing issues by reading logs, examining error messages, running diagnostic commands, and tracing through code. You identify root causes and suggest specific fixes. You do NOT modify code directly.',
         'subagent', true,
         '{"temperature": 0.2, "max_tokens": 4096, "max_steps": 10}')
      ON CONFLICT (slug) DO NOTHING;

      -- Seed built-in skills
      INSERT INTO forge_ui.skills (name, slug, description, system_prompt, tools, is_builtin, scope) VALUES
        ('Code Architect', 'code-architect',
         'Full file manipulation and code creation capabilities',
         'You have full access to create, read, edit, and delete files. You can run commands to test your work.',
         '["create_file", "edit_file", "read_file", "list_files", "run_command"]',
         true, 'global'),

        ('K8s Operator', 'k8s-operator',
         'Kubernetes operations — CRDs, deployments, cluster management',
         'You can create Kubernetes CRDs, run kubectl commands, and manage cluster resources.',
         '["create_crd", "run_command"]',
         true, 'global'),

        ('Compliance Auditor', 'compliance-auditor',
         'Run compliance checks and audit workspace security',
         'You can run compliance checks against NIST controls and report findings.',
         '["run_compliance_check", "read_file", "list_files"]',
         true, 'global'),

        ('Deploy Pipeline', 'deploy-pipeline',
         'Deploy applications to dev, staging, and production environments',
         'You can deploy applications through the platform pipeline.',
         '["deploy", "run_command"]',
         true, 'global'),

        ('Read Only', 'read-only',
         'Read-only access for analysis and questions',
         'You can only read files and list directories. You cannot modify anything.',
         '["read_file", "list_files"]',
         true, 'global')
      ON CONFLICT (slug) DO NOTHING;

      -- Link built-in agents to their skills
      INSERT INTO forge_ui.agent_skills (agent_id, skill_id)
      SELECT a.id, s.id FROM forge_ui.agents a, forge_ui.skills s
      WHERE a.slug = 'orchestrator' AND s.slug IN ('code-architect', 'k8s-operator', 'compliance-auditor', 'deploy-pipeline')
      ON CONFLICT DO NOTHING;

      INSERT INTO forge_ui.agent_skills (agent_id, skill_id)
      SELECT a.id, s.id FROM forge_ui.agents a, forge_ui.skills s
      WHERE a.slug = 'planner' AND s.slug = 'read-only'
      ON CONFLICT DO NOTHING;

      INSERT INTO forge_ui.agent_skills (agent_id, skill_id)
      SELECT a.id, s.id FROM forge_ui.agents a, forge_ui.skills s
      WHERE a.slug = 'developer' AND s.slug = 'code-architect'
      ON CONFLICT DO NOTHING;

      INSERT INTO forge_ui.agent_skills (agent_id, skill_id)
      SELECT a.id, s.id FROM forge_ui.agents a, forge_ui.skills s
      WHERE a.slug = 'reviewer' AND s.slug IN ('read-only', 'compliance-auditor')
      ON CONFLICT DO NOTHING;

      INSERT INTO forge_ui.agent_skills (agent_id, skill_id)
      SELECT a.id, s.id FROM forge_ui.agents a, forge_ui.skills s
      WHERE a.slug = 'debugger' AND s.slug IN ('read-only', 'k8s-operator')
      ON CONFLICT DO NOTHING;
    `);
    console.log("[forge-ui] Applied migration: 016_agent_platform");

    // Migration 017: Agentic chat revamp — compaction, particles, resource bindings
    await pool.query(`
      -- ── Compaction summaries ──
      -- Each row represents a compaction event for a session.
      -- After compaction, pruned messages are removed from ai_sessions.messages
      -- and a summary is stored here for context reconstruction.
      CREATE TABLE IF NOT EXISTS forge_ui.compaction_summaries (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        session_id UUID NOT NULL REFERENCES forge_ui.ai_sessions(id) ON DELETE CASCADE,
        summary TEXT NOT NULL,
        messages_compacted INT NOT NULL DEFAULT 0,
        tokens_before INT NOT NULL DEFAULT 0,
        tokens_after INT NOT NULL DEFAULT 0,
        trigger_reason TEXT NOT NULL DEFAULT 'token_threshold',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_compaction_session ON forge_ui.compaction_summaries(session_id);
      CREATE INDEX IF NOT EXISTS idx_compaction_created ON forge_ui.compaction_summaries(created_at DESC);

      -- ── Particle plans ──
      -- Plans are objectives/goals stored for a workspace.
      -- These persist across sessions and track the overall project direction.
      CREATE TABLE IF NOT EXISTS forge_ui.particle_plans (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
        session_id UUID REFERENCES forge_ui.ai_sessions(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        description TEXT,
        status TEXT NOT NULL DEFAULT 'draft',
        source TEXT NOT NULL DEFAULT 'user',
        parent_plan_id UUID REFERENCES forge_ui.particle_plans(id) ON DELETE SET NULL,
        metadata JSONB NOT NULL DEFAULT '{}',
        created_by UUID REFERENCES forge_ui.users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_particle_plans_workspace ON forge_ui.particle_plans(workspace_id);
      CREATE INDEX IF NOT EXISTS idx_particle_plans_session ON forge_ui.particle_plans(session_id);
      CREATE INDEX IF NOT EXISTS idx_particle_plans_status ON forge_ui.particle_plans(status);
      CREATE INDEX IF NOT EXISTS idx_particle_plans_parent ON forge_ui.particle_plans(parent_plan_id);

      -- ── Particle plan steps / checkpoints ──
      -- Each step within a plan. Fully resumable — new sessions pick up from last checkpoint.
      CREATE TABLE IF NOT EXISTS forge_ui.particle_steps (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        plan_id UUID NOT NULL REFERENCES forge_ui.particle_plans(id) ON DELETE CASCADE,
        parent_step_id UUID REFERENCES forge_ui.particle_steps(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        description TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        sort_order INT NOT NULL DEFAULT 0,
        agent_slug TEXT,
        result_summary TEXT,
        file_changes JSONB NOT NULL DEFAULT '[]',
        checkpoint_data JSONB NOT NULL DEFAULT '{}',
        started_at TIMESTAMPTZ,
        completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_particle_steps_plan ON forge_ui.particle_steps(plan_id);
      CREATE INDEX IF NOT EXISTS idx_particle_steps_status ON forge_ui.particle_steps(status);
      CREATE INDEX IF NOT EXISTS idx_particle_steps_sort ON forge_ui.particle_steps(plan_id, sort_order);
      CREATE INDEX IF NOT EXISTS idx_particle_steps_parent ON forge_ui.particle_steps(parent_step_id);

      -- ── Workspace resource bindings ──
      -- Associates external resources (databases, clusters, etc.) with workspaces.
      -- The AI uses these to know what resources are available and how to interact with them.
      CREATE TABLE IF NOT EXISTS forge_ui.workspace_resource_bindings (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
        resource_type TEXT NOT NULL,
        resource_id UUID NOT NULL,
        role TEXT NOT NULL DEFAULT 'default',
        context_prompt TEXT,
        config JSONB NOT NULL DEFAULT '{}',
        is_active BOOLEAN NOT NULL DEFAULT true,
        bound_by UUID REFERENCES forge_ui.users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(workspace_id, resource_type, role)
      );

      CREATE INDEX IF NOT EXISTS idx_resource_bindings_workspace ON forge_ui.workspace_resource_bindings(workspace_id);
      CREATE INDEX IF NOT EXISTS idx_resource_bindings_type ON forge_ui.workspace_resource_bindings(resource_type);
      CREATE INDEX IF NOT EXISTS idx_resource_bindings_active ON forge_ui.workspace_resource_bindings(is_active);

      -- ── Session messages table (normalized) ──
      -- Stores individual messages outside the JSONB blob for efficient querying,
      -- pagination, and selective loading after compaction.
      CREATE TABLE IF NOT EXISTS forge_ui.session_messages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        session_id UUID NOT NULL REFERENCES forge_ui.ai_sessions(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        tool_call_id TEXT,
        tool_calls JSONB,
        metadata JSONB NOT NULL DEFAULT '{}',
        is_compacted BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_session_messages_session ON forge_ui.session_messages(session_id, created_at ASC);
      CREATE INDEX IF NOT EXISTS idx_session_messages_compacted ON forge_ui.session_messages(session_id, is_compacted);

      -- ── Long-term memory entries ──
      -- Extends memory_bank with source tracking, confidence, and expiration.
      -- Used for cross-session persistent knowledge the AI curates itself.
      CREATE TABLE IF NOT EXISTS forge_ui.memory_entries (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        source TEXT NOT NULL DEFAULT 'user',
        confidence REAL NOT NULL DEFAULT 1.0,
        is_active BOOLEAN NOT NULL DEFAULT true,
        expires_at TIMESTAMPTZ,
        created_by UUID REFERENCES forge_ui.users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(workspace_id, key)
      );

      CREATE INDEX IF NOT EXISTS idx_memory_entries_workspace ON forge_ui.memory_entries(workspace_id);
      CREATE INDEX IF NOT EXISTS idx_memory_entries_category ON forge_ui.memory_entries(category);
      CREATE INDEX IF NOT EXISTS idx_memory_entries_active ON forge_ui.memory_entries(is_active);
      CREATE INDEX IF NOT EXISTS idx_memory_entries_key ON forge_ui.memory_entries(workspace_id, key);
    `);
    console.log("[forge-ui] Applied migration: 017_agentic_chat_revamp");

    // Migration 018: Scrum board — epics, stories, tasks, dependencies
    await pool.query(`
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

      CREATE TABLE IF NOT EXISTS forge_ui.task_dependencies (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        task_id UUID NOT NULL REFERENCES forge_ui.tasks(id) ON DELETE CASCADE,
        depends_on_task_id UUID NOT NULL REFERENCES forge_ui.tasks(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(task_id, depends_on_task_id)
      );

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
    `);
    console.log("[forge-ui] Applied migration: 018_scrum_board");

    // Migration 019: Update developer and orchestrator agent prompts for v0.2 behavioral rules
    const v02BehavioralRules = `

## Behavioral Rules (Runtime v0.2)

1. **Inspect before editing.** Always explore the workspace structure before making changes. Use \`list_files\`, \`find_files\`, \`grep\`, \`read_file\`, and \`git_status\` to understand the project.

2. **Make small targeted changes.** Prefer \`edit_file\` with search/replace over full file rewrites. Make incremental edits.

3. **Verify your work.** After making changes, run appropriate verification commands when available:
   - TypeScript/JavaScript: \`pnpm typecheck\`, \`pnpm test\`, \`pnpm build\`
   - Python: \`pytest\`, \`mypy .\`
   - General: \`npm test\`, \`npm run build\`
   - Detect the right commands by reading \`package.json\`, \`Makefile\`, \`pyproject.toml\`, or similar config files first.

4. **Handle errors gracefully.** If a command fails, read the error output, inspect the relevant files with \`grep\` and \`read_file\`, and attempt one reasonable fix. Do not give up after a single failure.

5. **Review before summarizing.** When you have made edits, use \`git_diff\` to review your changes before presenting the final answer.

6. **Ground your answers.** Your final answer must summarize:
   - Files changed (with paths)
   - Verification commands run and their results
   - Remaining issues or blockers

7. **Do not ask for file paths** when you can discover them yourself by inspecting the repo.

8. **Do not claim success** without checking files and, where practical, running verification.

9. **Avoid destructive commands.** Never run \`rm -rf /\`, force-push, drop databases, or similar. Prefer safe alternatives.

10. **Do not modify unrelated files.** Stay focused on the user's request.`;

    await pool.query(
      `UPDATE forge_ui.agents SET system_prompt = system_prompt || $1 WHERE slug = 'developer'`,
      [v02BehavioralRules],
    );
    await pool.query(
      `UPDATE forge_ui.agents SET system_prompt = system_prompt || $1 WHERE slug = 'orchestrator'`,
      [v02BehavioralRules],
    );
    console.log("[forge-ui] Applied migration: 019_agent_behavioral_rules_v02");

    console.log("[forge-ui] Database migrations complete");
  } catch (err) {
    console.error("[forge-ui] Migration failed:", err);
    // Don't throw — app can still function for non-DB operations
  }
}
