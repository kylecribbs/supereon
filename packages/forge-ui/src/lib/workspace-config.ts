/**
 * Workspace Configuration Injection
 *
 * Generates OpenCode and workspace agent configuration from workspace settings.
 * Config is injected into the workspace container via Kubernetes ConfigMap on startup.
 */

import { queryOne } from "@/lib/db";
import { getAgentModelConfig, listAIProviders } from "@/lib/settings";

interface WorkspaceConfig {
  opencode: {
    model: string;
    provider_url: string;
    temperature: number;
    max_tokens: number;
    system_prompt: string;
    tools: string[];
  };
  platform: {
    workspace_id: string;
    workspace_slug: string;
    k8s_namespace: string;
    api_base: string;
  };
  memory_bank: {
    enabled: boolean;
    auto_include: boolean;
  };
}

interface WorkspaceInfo {
  id: string;
  slug: string;
  k8s_namespace: string | null;
}

/**
 * Build the full workspace configuration for a given workspace.
 * This config gets injected into the workspace container.
 */
export async function buildWorkspaceConfig(
  workspace: WorkspaceInfo,
): Promise<WorkspaceConfig> {
  // Get the active AI provider
  const providers = await listAIProviders();
  const activeProvider = providers.find((p) => p.is_active);

  // Get the orchestrator agent config (used as default for OpenCode)
  const agentConfig = await getAgentModelConfig("orchestrator");

  const providerConfig = (activeProvider?.config ?? {}) as Record<string, unknown>;
  const defaultModel =
    typeof providerConfig?.default_model === "string"
      ? providerConfig.default_model
      : undefined;

  const model = agentConfig?.model_id || defaultModel || "gpt-4o";
  const temperature =
    (agentConfig?.config?.temperature as number) ?? 0.3;
  const maxTokens = (agentConfig?.config?.max_tokens as number) ?? 4096;
  const systemPrompt =
    agentConfig?.system_prompt ?? buildDefaultSystemPrompt(workspace);

  return {
    opencode: {
      model,
      provider_url: activeProvider?.api_url ?? "",
      temperature,
      max_tokens: maxTokens,
      system_prompt: systemPrompt,
      tools: [
        "create_file",
        "edit_file",
        "read_file",
        "list_files",
        "run_command",
        "deploy",
        "run_compliance_check",
        "create_crd",
      ],
    },
    platform: {
      workspace_id: workspace.id,
      workspace_slug: workspace.slug,
      k8s_namespace: workspace.k8s_namespace ?? `ws-${workspace.slug}`,
      api_base: process.env.FORGE_API_URL ?? "http://forge-ui:3000",
    },
    memory_bank: {
      enabled: true,
      auto_include: true,
    },
  };
}

/**
 * Generate a Kubernetes ConfigMap with the workspace configuration.
 * This ConfigMap is mounted into the workspace container on startup.
 */
export async function generateWorkspaceConfigMap(
  workspace: WorkspaceInfo,
): Promise<{
  name: string;
  namespace: string;
  data: Record<string, string>;
}> {
  const config = await buildWorkspaceConfig(workspace);

  return {
    name: `ws-config-${workspace.slug}`,
    namespace: workspace.k8s_namespace ?? `ws-${workspace.slug}`,
    data: {
      "opencode.json": JSON.stringify(config.opencode, null, 2),
      "platform.json": JSON.stringify(config.platform, null, 2),
      "memory-bank.json": JSON.stringify(config.memory_bank, null, 2),
    },
  };
}

/**
 * Build the default system prompt for a workspace.
 * Includes platform context, workspace details, and available tools.
 */
function buildDefaultSystemPrompt(workspace: WorkspaceInfo): string {
  return `You are the SecureAI Forge AI Assistant, working in workspace "${workspace.slug}".

## Platform Context
- Architecture: PostgreSQL for data, model-proxy for AI, K8s for infrastructure
- Each workspace gets its own K8s namespace with ResourceQuotas and NetworkPolicies
- All deployments go through a dev → staging → production pipeline

## Workspace
- ID: ${workspace.id}
- Slug: ${workspace.slug}
- K8s Namespace: ${workspace.k8s_namespace ?? `ws-${workspace.slug}`}

## Available Tools
- create_file: Create a new file in the workspace
- edit_file: Edit an existing file (full replace or search/replace)
- read_file: Read a file from the workspace
- list_files: List directory contents
- run_command: Execute a shell command in the workspace
- deploy: Deploy the application to a specific environment
- run_compliance_check: Run compliance checks
- create_crd: Create a K8s CRD manifest

## Guidelines
- Always read existing files before editing them
- When building an app, create a proper project structure with ALL necessary files
- Use PostgreSQL for all data storage
- Test your work by running commands
- Deploy to dev environment first
- Be thorough and complete — don't leave TODOs or placeholders
- After building, run a quick test to verify it works`;
}

/**
 * Get the workspace info needed for config generation.
 */
export async function getWorkspaceInfo(
  workspaceId: string,
): Promise<WorkspaceInfo | null> {
  return queryOne<WorkspaceInfo>(
    "SELECT id, slug, k8s_namespace FROM forge_ui.workspaces WHERE id = $1",
    [workspaceId],
  );
}
