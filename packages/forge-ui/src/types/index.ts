// ── Workspace ──
export type WorkspaceStatus =
  | "creating"
  | "running"
  | "stopped"
  | "error"
  | "deleted";

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  owner_id: string;
  app_cr_name: string | null;
  namespace: string | null;
  template: string | null;
  status: WorkspaceStatus;
  container_pod: string | null;
  agent_url: string | null;
  agent_token: string | null;
  opencode_url: string | null;
  ide_url: string | null;
  k8s_namespace: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateWorkspaceInput {
  name: string;
  description?: string;
  template?: string;
}

// ── Workspace Members ──
export type MemberRole = "owner" | "editor" | "viewer";

export interface WorkspaceMember {
  workspace_id: string;
  user_id: string;
  role: MemberRole;
  invited_at: string;
  accepted_at: string | null;
}

// ── Activity ──
export interface WorkspaceActivity {
  id: string;
  workspace_id: string;
  user_id: string | null;
  action: string;
  details: Record<string, unknown> | null;
  created_at: string;
}

// ── AI Sessions ──
export type SessionStatus = "active" | "completed" | "abandoned" | "deleted";

export interface AISession {
  id: string;
  workspace_id: string;
  user_id: string;
  title: string | null;
  messages: ChatMessage[];
  tool_calls: ToolCall[];
  model: string | null;
  agent_mode: string;
  status: SessionStatus;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  timestamp?: string;
  tool_call_id?: string;
  tool_calls?: ToolCall[];
}

export interface ToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

// ── Pipeline ──
export type PipelineStage =
  | "init"
  | "build"
  | "scan"
  | "test"
  | "deploy"
  | "verify";
export type StageStatus = "pending" | "running" | "success" | "failed" | "skipped";

export interface PipelineStageRow {
  id: string;
  workspace_id: string;
  name: string;
  environment: "dev" | "staging" | "production";
  status: StageStatus;
  started_at: string | null;
  completed_at: string | null;
  logs: Array<{ timestamp: string; level: string; message: string }>;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface PipelineStageInfo {
  name: PipelineStage;
  status: StageStatus;
  environment: "dev" | "staging" | "production";
  started_at: string | null;
  completed_at: string | null;
  logs: string[];
}

export interface Pipeline {
  workspace_id: string;
  stages: PipelineStageInfo[];
  current_stage: PipelineStage | null;
}

// ── Compliance ──
export type ControlStatus =
  | "implemented"
  | "partial"
  | "planned"
  | "not_implemented";

export interface ComplianceControl {
  id: string;
  family: string;
  title: string;
  status: ControlStatus;
  description: string;
  implementation: string | null;
  last_assessed: string | null;
}

export interface ComplianceSummary {
  total: number;
  implemented: number;
  partial: number;
  planned: number;
  not_implemented: number;
  compliance_percentage: number;
}

// ── Auth ──
export interface User {
  id: string;
  email: string;
  name: string;
  role: "admin" | "user";
}

// ── Workspace Compliance (per-workspace override) ──
export interface WorkspaceCompliance {
  workspace_id: string;
  control_id: string;
  status: ControlStatus;
  notes: string | null;
  assessed_by: string | null;
  assessed_at: string;
}

export interface ComplianceResponse {
  summary: ComplianceSummary;
  controls: Array<ComplianceControl & { workspace_status?: string; notes?: string }>;
  drift: Array<{ control_id: string; expected: string; actual: string }>;
}

// ── API Responses ──
export interface ApiResponse<T> {
  data: T;
  error?: never;
}

export interface ApiError {
  data?: never;
  error: {
    code: string;
    message: string;
  };
}

// ── Cluster Registry ──
export type ClusterAuthType =
  | "kubeconfig"
  | "service_account_token"
  | "username_password"
  | "oidc"
  | "aws_iam"
  | "gcp_service_account";

export type ClusterHealthStatus = "healthy" | "degraded" | "unhealthy" | "unknown";

export interface ClusterTag {
  key: string;
  value: string;
}

export interface ClusterCapabilities {
  workload_types?: string[];
  security_boundaries?: string[];
  egress_options?: string[];
  gpu_available?: boolean;
  max_memory?: string;
  max_cpu?: string;
  [key: string]: unknown;
}

export interface ClusterRegistry {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  endpoint: string;
  credentials_encrypted: string | null;
  auth_type: ClusterAuthType;
  region: string | null;
  tags: Record<string, string>;
  capabilities: ClusterCapabilities;
  is_active: boolean;
  health_status: ClusterHealthStatus;
  health_last_checked: string | null;
  health_message: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateClusterInput {
  name: string;
  description?: string;
  endpoint: string;
  auth_type: ClusterAuthType;
  credentials?: string;
  region?: string;
  tags?: Record<string, string>;
  capabilities?: ClusterCapabilities;
}

export interface UpdateClusterInput extends Partial<CreateClusterInput> {
  is_active?: boolean;
}

// ── Cluster Access Control ──
export type ClusterPermission = "admin" | "use" | "view";
export type PrincipalType = "user" | "group" | "workspace";

export interface ClusterAccess {
  id: string;
  cluster_id: string;
  principal_type: PrincipalType;
  principal_id: string;
  permission: ClusterPermission;
  granted_by: string | null;
  granted_at: string;
  // Joined for display
  principal_name?: string;
  cluster_name?: string;
}

export interface GrantClusterAccessInput {
  principal_type: PrincipalType;
  principal_id: string;
  permission: ClusterPermission;
}

// ── Workspace Deploy Targets ──
export type DeployEnvironment = "dev" | "staging" | "production";

export interface WorkspaceDeployTarget {
  id: string;
  workspace_id: string;
  cluster_id: string;
  environment: DeployEnvironment;
  namespace: string | null;
  config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  // Joined for display
  cluster_name?: string;
  cluster_endpoint?: string;
  cluster_health_status?: ClusterHealthStatus;
}

export interface SetDeployTargetInput {
  cluster_id: string;
  environment: DeployEnvironment;
  namespace?: string;
  config?: Record<string, unknown>;
}

// ── Namespace Dashboard ──
export interface NamespacePod {
  name: string;
  status: string;
  restarts: number;
  cpu: string | null;
  memory: string | null;
  age: string;
  containers: number;
}

export interface NamespaceDeployment {
  name: string;
  replicas: number;
  ready: number;
  updated: number;
  available: number;
  age: string;
  images: string[];
}

export interface NamespaceService {
  name: string;
  type: string;
  clusterIP: string;
  ports: string[];
  age: string;
}

export interface NamespacePVC {
  name: string;
  status: string;
  capacity: string;
  storageClass: string;
  age: string;
}

export interface NamespaceEvent {
  type: string;
  reason: string;
  message: string;
  count: number;
  lastSeen: string;
  object: string;
}

export interface NamespaceStats {
  pods: number;
  deployments: number;
  services: number;
  pvcs: number;
  cpuTotal: string;
  memoryTotal: string;
}

// ── Agent Platform ──

export type AgentMode = "primary" | "subagent";

export interface Agent {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  system_prompt: string;
  model_id: string | null;
  ai_provider_id: string | null;
  config: Record<string, unknown>;
  mode: AgentMode;
  is_active: boolean;
  is_builtin: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  // Resolved at runtime
  skills?: Skill[];
  tools?: string[];
}

export interface CreateAgentInput {
  name: string;
  slug: string;
  description?: string;
  system_prompt: string;
  model_id?: string;
  ai_provider_id?: string;
  config?: Record<string, unknown>;
  mode?: AgentMode;
  skill_slugs?: string[];
}

export interface UpdateAgentInput extends Partial<CreateAgentInput> {
  is_active?: boolean;
}

export type SkillScope = "global" | "org" | "workspace";

export interface Skill {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  system_prompt: string | null;
  tools: string[];
  is_active: boolean;
  is_builtin: boolean;
  scope: SkillScope;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateSkillInput {
  name: string;
  slug: string;
  description?: string;
  system_prompt?: string;
  tools?: string[];
  scope?: SkillScope;
}

export interface UpdateSkillInput extends Partial<CreateSkillInput> {
  is_active?: boolean;
}

export type AgentRunStatus = "running" | "completed" | "failed" | "cancelled";

export interface AgentRun {
  id: string;
  session_id: string;
  agent_id: string;
  parent_run_id: string | null;
  status: AgentRunStatus;
  started_at: string;
  completed_at: string | null;
  result_summary: string | null;
  tokens_used: number;
  cost: number;
  // Resolved at runtime
  agent?: Agent;
  children?: AgentRun[];
}

export interface CreateAgentRunInput {
  session_id: string;
  agent_slug: string;
  parent_run_id?: string;
}

// ── Compaction ──

export type CompactionTrigger = "token_threshold" | "plan_step_done" | "subagent_return" | "manual";

export interface CompactionSummary {
  id: string;
  session_id: string;
  summary: string;
  messages_compacted: number;
  tokens_before: number;
  tokens_after: number;
  trigger_reason: CompactionTrigger;
  created_at: string;
}

// ── Particles (Plans & Steps) ──

export type PlanStatus = "draft" | "in_progress" | "completed" | "abandoned" | "paused";
export type PlanSource = "user" | "ai" | "plan_mode";
export type StepStatus = "pending" | "in_progress" | "completed" | "failed" | "skipped" | "cancelled";

export interface ParticlePlan {
  id: string;
  workspace_id: string;
  session_id: string | null;
  title: string;
  description: string | null;
  status: PlanStatus;
  source: PlanSource;
  parent_plan_id: string | null;
  metadata: Record<string, unknown>;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  // Resolved at runtime
  steps?: ParticleStep[];
}

export interface ParticleStep {
  id: string;
  plan_id: string;
  parent_step_id: string | null;
  title: string;
  description: string | null;
  status: StepStatus;
  sort_order: number;
  agent_slug: string | null;
  result_summary: string | null;
  file_changes: Array<{ path: string; action: "create" | "edit" | "delete" }>;
  checkpoint_data: Record<string, unknown>;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  // Resolved at runtime
  children?: ParticleStep[];
}

export interface CreatePlanInput {
  title: string;
  description?: string;
  source?: PlanSource;
  parent_plan_id?: string;
  metadata?: Record<string, unknown>;
  steps?: CreateStepInput[];
}

export interface CreateStepInput {
  title: string;
  description?: string;
  agent_slug?: string;
  sort_order?: number;
  parent_step_id?: string;
}

export interface UpdateStepInput {
  title?: string;
  description?: string;
  status?: StepStatus;
  agent_slug?: string;
  result_summary?: string;
  file_changes?: Array<{ path: string; action: "create" | "edit" | "delete" }>;
  checkpoint_data?: Record<string, unknown>;
}

// ── Workspace Resource Bindings ──

export type ResourceBindingRole = "default" | "primary" | "secondary" | "readonly";

export interface WorkspaceResourceBinding {
  id: string;
  workspace_id: string;
  resource_type: string;
  resource_id: string;
  role: ResourceBindingRole;
  context_prompt: string | null;
  config: Record<string, unknown>;
  is_active: boolean;
  bound_by: string | null;
  created_at: string;
  updated_at: string;
  // Joined for display
  resource_name?: string;
  resource_details?: Record<string, unknown>;
}

export interface BindResourceInput {
  resource_type: string;
  resource_id: string;
  role?: ResourceBindingRole;
  context_prompt?: string;
  config?: Record<string, unknown>;
}

// ── Session Messages (normalized) ──

export interface SessionMessage {
  id: string;
  session_id: string;
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  tool_call_id: string | null;
  tool_calls: ToolCall[] | null;
  metadata: Record<string, unknown>;
  is_compacted: boolean;
  created_at: string;
}

// ── Long-term Memory ──

export type MemorySource = "user" | "ai" | "system" | "import";
export type MemoryCategory = "architecture" | "decisions" | "instructions" | "constraints" | "preferences" | "general";

export interface MemoryEntry {
  id: string;
  workspace_id: string;
  key: string;
  value: string;
  category: MemoryCategory;
  source: MemorySource;
  confidence: number;
  is_active: boolean;
  expires_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface UpsertMemoryInput {
  key: string;
  value: string;
  category?: MemoryCategory;
  source?: MemorySource;
  confidence?: number;
  expires_at?: string;
}

// ── Scrum Board ──

export type ScrumStatus =
  | "backlog"
  | "to_do"
  | "in_progress"
  | "test"
  | "human_review"
  | "done";

export interface Epic {
  id: string;
  workspace_id: string;
  session_id: string | null;
  title: string;
  description: string | null;
  status: ScrumStatus;
  priority: number;
  sort_order: number;
  metadata: Record<string, unknown>;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  // Resolved at runtime
  stories?: Story[];
}

export interface Story {
  id: string;
  epic_id: string;
  workspace_id: string;
  session_id: string | null;
  title: string;
  description: string | null;
  status: ScrumStatus;
  priority: number;
  sort_order: number;
  agent_slug: string | null;
  agent_override: string | null;
  metadata: Record<string, unknown>;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  // Resolved at runtime
  tasks?: Task[];
}

export interface Task {
  id: string;
  story_id: string;
  epic_id: string;
  workspace_id: string;
  session_id: string | null;
  title: string;
  description: string | null;
  status: ScrumStatus;
  priority: number;
  sort_order: number;
  agent_slug: string | null;
  agent_override: string | null;
  result_summary: string | null;
  file_changes: Array<{ path: string; action: "create" | "edit" | "delete" }>;
  output: string | null;
  metadata: Record<string, unknown>;
  started_at: string | null;
  completed_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  // Resolved at runtime
  dependencies?: TaskDependency[];
}

export interface TaskDependency {
  id: string;
  task_id: string;
  depends_on_task_id: string;
  created_at: string;
}

// ── Scrum Input Types ──

export interface CreateEpicInput {
  title: string;
  description?: string;
  status?: ScrumStatus;
  priority?: number;
  sort_order?: number;
  metadata?: Record<string, unknown>;
}

export interface UpdateEpicInput {
  title?: string;
  description?: string;
  status?: ScrumStatus;
  priority?: number;
  sort_order?: number;
  metadata?: Record<string, unknown>;
}

export interface CreateStoryInput {
  title: string;
  description?: string;
  status?: ScrumStatus;
  priority?: number;
  sort_order?: number;
  agent_slug?: string;
  agent_override?: string;
  metadata?: Record<string, unknown>;
}

export interface UpdateStoryInput {
  title?: string;
  description?: string;
  status?: ScrumStatus;
  priority?: number;
  sort_order?: number;
  agent_slug?: string;
  agent_override?: string;
  metadata?: Record<string, unknown>;
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  status?: ScrumStatus;
  priority?: number;
  sort_order?: number;
  agent_slug?: string;
  agent_override?: string;
  metadata?: Record<string, unknown>;
}

export interface UpdateTaskInput {
  title?: string;
  description?: string;
  status?: ScrumStatus;
  priority?: number;
  sort_order?: number;
  agent_slug?: string;
  agent_override?: string;
  result_summary?: string;
  file_changes?: Array<{ path: string; action: "create" | "edit" | "delete" }>;
  output?: string;
  metadata?: Record<string, unknown>;
}

// ── Board Summary ──

export interface BoardSummary {
  epics: Array<Epic & { stories: Array<Story & { tasks: Task[] }> }>;
  counts: {
    epics: Record<ScrumStatus, number>;
    stories: Record<ScrumStatus, number>;
    tasks: Record<ScrumStatus, number>;
  };
}

// ── Orchestrator SSE Events ──

export interface OrchestratorEvent {
  type:
    | "session_id"
    | "token"
    | "tool_call"
    | "tool_result"
    | "agent_switch"
    | "subagent_spawn"
    | "subagent_result"
    | "skill_activated"
    | "compaction"
    | "plan_update"
    | "step_update"
    | "memory_update"
    | "question"
    | "context_update"
    | "error"
    | "done"
    | "scrum_update"
    | "task_status"
    | "board_generated";
  data: unknown;
}
