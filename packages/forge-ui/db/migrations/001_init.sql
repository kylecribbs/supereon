-- SecureAI Forge UI Database Schema — Idempotent Convergence DDL
-- Schema: forge_ui
--
-- This migration is designed to be run repeatedly (idempotent).
-- Uses IF NOT EXISTS, ON CONFLICT DO UPDATE for all statements.
-- No migration history tracking — the installer converges to this state.

-- ── Extensions ──────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ── Schema ──────────────────────────────────────────────────
CREATE SCHEMA IF NOT EXISTS forge_ui;

-- ── Workspaces ──────────────────────────────────────────────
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Workspace Members ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS forge_ui.workspace_members (
  workspace_id UUID REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'viewer',
  invited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  accepted_at TIMESTAMPTZ,
  PRIMARY KEY (workspace_id, user_id)
);

-- ── Workspace Activity ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS forge_ui.workspace_activity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
  user_id TEXT,
  action TEXT NOT NULL,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── AI Sessions ─────────────────────────────────────────────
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

-- ── Interview Sessions ─────────────────────────────────────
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

-- ── Pipeline Stages ────────────────────────────────────────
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

-- ── Compliance Controls ────────────────────────────────────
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

-- ── Workspace Compliance ───────────────────────────────────
CREATE TABLE IF NOT EXISTS forge_ui.workspace_compliance (
  workspace_id UUID NOT NULL REFERENCES forge_ui.workspaces(id) ON DELETE CASCADE,
  control_id TEXT NOT NULL REFERENCES forge_ui.compliance_controls(id),
  status TEXT NOT NULL DEFAULT 'not_implemented',
  notes TEXT,
  assessed_by TEXT,
  assessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (workspace_id, control_id)
);

-- ── AI Providers ────────────────────────────────────────────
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

-- ── Database Providers ──────────────────────────────────────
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

-- ── Agent-to-Model Mapping ─────────────────────────────────
CREATE TABLE IF NOT EXISTS forge_ui.agent_model_mapping (
  agent_name TEXT PRIMARY KEY,
  ai_provider_id UUID REFERENCES forge_ui.ai_providers(id) ON DELETE SET NULL,
  model_id TEXT NOT NULL,
  system_prompt TEXT,
  config JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Cluster Registries ──────────────────────────────────────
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

-- ── Cluster Access Control ──────────────────────────────────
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

-- ── Workspace Deploy Targets ────────────────────────────────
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

-- ── Indexes (idempotent via IF NOT EXISTS) ──────────────────
CREATE INDEX IF NOT EXISTS idx_workspaces_owner ON forge_ui.workspaces (owner_id);
CREATE INDEX IF NOT EXISTS idx_workspaces_status ON forge_ui.workspaces (status);
CREATE INDEX IF NOT EXISTS idx_workspace_activity_workspace ON forge_ui.workspace_activity (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_sessions_workspace ON forge_ui.ai_sessions (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_sessions_user ON forge_ui.ai_sessions (user_id, status);
CREATE INDEX IF NOT EXISTS idx_pipeline_stages_workspace ON forge_ui.pipeline_stages (workspace_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_workspace_compliance_workspace ON forge_ui.workspace_compliance (workspace_id);
CREATE INDEX IF NOT EXISTS idx_compliance_controls_family ON forge_ui.compliance_controls (family);
CREATE INDEX IF NOT EXISTS idx_ai_providers_active ON forge_ui.ai_providers (is_active);
CREATE INDEX IF NOT EXISTS idx_db_providers_active ON forge_ui.db_providers (is_active);
CREATE INDEX IF NOT EXISTS idx_cluster_registries_slug ON forge_ui.cluster_registries (slug);
CREATE INDEX IF NOT EXISTS idx_cluster_registries_active ON forge_ui.cluster_registries (is_active);
CREATE INDEX IF NOT EXISTS idx_cluster_access_cluster ON forge_ui.cluster_access (cluster_id);
CREATE INDEX IF NOT EXISTS idx_cluster_access_principal ON forge_ui.cluster_access (principal_type, principal_id);
CREATE INDEX IF NOT EXISTS idx_workspace_deploy_targets_workspace ON forge_ui.workspace_deploy_targets (workspace_id);
CREATE INDEX IF NOT EXISTS idx_workspace_deploy_targets_cluster ON forge_ui.workspace_deploy_targets (cluster_id);

-- ── Seed: NIST 800-53 Controls (upsert) ────────────────────
INSERT INTO forge_ui.compliance_controls (id, family, title, description, status, implementation) VALUES
  ('AC-2',  'Access Control',      'Account Management',                  'Automated account creation, modification, and deletion.', 'implemented', 'Platform manages accounts via OIDC/IdP integration.'),
  ('AC-3',  'Access Control',      'Access Enforcement',                  'Enforce approved authorizations for logical access.', 'implemented', 'ABAC engine enforces role-based access per workspace.'),
  ('AC-6',  'Access Control',      'Least Privilege',                     'Use least privilege — only the minimum necessary access.', 'implemented', 'Workspace roles limit actions. ABAC policies restrict cross-environment access.'),
  ('AU-2',  'Audit',               'Audit Events',                        'Identify and audit key security events.', 'implemented', 'All workspace actions logged to workspace_activity table.'),
  ('AU-6',  'Audit',               'Audit Review and Analysis',           'Review and analyze audit records for anomalies.', 'partial',     'Audit logs stored and queryable.'),
  ('AU-12', 'Audit',               'Audit Record Generation',             'Generate audit records for security-relevant events.', 'implemented', 'Every API call generates an audit record.'),
  ('CM-2',  'Configuration',       'Baseline Configuration',             'Develop and maintain baseline configuration.', 'implemented', 'Helm charts define baseline K8s configurations.'),
  ('CM-6',  'Configuration',       'Configuration Settings',             'Establish and enforce security configuration settings.', 'partial',     'ResourceQuotas and NetworkPolicies applied per namespace.'),
  ('IA-2',  'Identification',      'User Identification and Authentication', 'Uniquely identify and authenticate users.', 'implemented', 'OIDC/SAML SSO integration.'),
  ('IR-4',  'Incident Response',   'Incident Handling',                   'Implement incident handling capability.', 'planned',     'Incident response procedures documented.'),
  ('RA-5',  'Risk Assessment',     'Vulnerability Scanning',              'Scan for vulnerabilities.', 'partial',     'Trivy and Grype integrated in pipeline.'),
  ('SC-7',  'System Protection',   'Boundary Protection',                'Protect system boundaries.', 'implemented', 'NetworkPolicies enforce namespace isolation.'),
  ('SC-8',  'System Protection',   'Transmission Confidentiality',        'Protect data in transit.', 'implemented', 'All inter-service communication over TLS.'),
  ('SI-4',  'System Monitoring',   'System Monitoring',                   'Monitor system for security indicators.', 'planned',     'K8s health checks active.'),
  ('SI-7',  'System Integrity',    'Software and Information Integrity',  'Detect unauthorized changes.', 'partial',     'Image signing with Cosign available.')
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  family = EXCLUDED.family,
  updated_at = NOW();

-- ── Seed: Default Agent Model Mappings (upsert) ────────────
INSERT INTO forge_ui.agent_model_mapping (agent_name, model_id, config) VALUES
  ('orchestrator', 'gpt-4o', '{"temperature": 0.3, "max_tokens": 4096}'),
  ('planner',      'gpt-4o', '{"temperature": 0.4, "max_tokens": 4096}'),
  ('developer',    'gpt-4o', '{"temperature": 0.2, "max_tokens": 8192}'),
  ('reviewer',     'gpt-4o', '{"temperature": 0.1, "max_tokens": 4096}')
ON CONFLICT (agent_name) DO UPDATE SET
  config = EXCLUDED.config,
  updated_at = NOW();
