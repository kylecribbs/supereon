import { query, queryOne } from "./db";

// ── Types ──

export interface AIProvider {
  id: string;
  name: string;
  provider_type: string;
  api_url: string;
  api_key_encrypted: string | null;
  is_active: boolean;
  config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface CreateAIProviderInput {
  name: string;
  provider_type: string;
  api_url: string;
  api_key?: string;
  config?: Record<string, unknown>;
}

export interface DBProvider {
  id: string;
  name: string;
  provider_type: string;
  host: string;
  port: number;
  database: string;
  username: string;
  password_encrypted: string | null;
  is_active: boolean;
  config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface CreateDBProviderInput {
  name: string;
  host: string;
  port?: number;
  database: string;
  username: string;
  password?: string;
  config?: Record<string, unknown>;
}

export interface AgentModelMapping {
  agent_name: string;
  ai_provider_id: string | null;
  model_id: string;
  system_prompt: string | null;
  config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

// ── AI Providers ──

export async function listAIProviders(): Promise<AIProvider[]> {
  return query<AIProvider>(
    "SELECT * FROM forge_ui.ai_providers ORDER BY created_at DESC"
  );
}

export async function getAIProvider(id: string): Promise<AIProvider | null> {
  return queryOne<AIProvider>(
    "SELECT * FROM forge_ui.ai_providers WHERE id = $1",
    [id]
  );
}

export async function createAIProvider(input: CreateAIProviderInput): Promise<AIProvider> {
  return queryOne<AIProvider>(
    `INSERT INTO forge_ui.ai_providers (name, provider_type, api_url, api_key_encrypted, config)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     RETURNING *`,
    [input.name, input.provider_type, input.api_url, input.api_key || null, JSON.stringify(input.config || {})]
  ) as Promise<AIProvider>;
}

export async function updateAIProvider(id: string, input: Partial<CreateAIProviderInput & { is_active?: boolean }>): Promise<AIProvider | null> {
  const sets: string[] = [];
  const values: unknown[] = [id]; // $1 = id for WHERE clause
  let idx = 1;

  if (input.name !== undefined) { sets.push(`name = $${++idx}`); values.push(input.name); }
  if (input.provider_type !== undefined) { sets.push(`provider_type = $${++idx}`); values.push(input.provider_type); }
  if (input.api_url !== undefined) { sets.push(`api_url = $${++idx}`); values.push(input.api_url); }
  if (input.api_key !== undefined) { sets.push(`api_key_encrypted = $${++idx}`); values.push(input.api_key); }
  if (input.is_active !== undefined) { sets.push(`is_active = $${++idx}`); values.push(input.is_active); }
  if (input.config !== undefined) { sets.push(`config = $${++idx}::jsonb`); values.push(JSON.stringify(input.config)); }

  if (sets.length === 0) return getAIProvider(id);

  sets.push(`updated_at = NOW()`);

  return queryOne<AIProvider>(
    `UPDATE forge_ui.ai_providers SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
    values
  );
}

export async function deleteAIProvider(id: string): Promise<void> {
  await query("DELETE FROM forge_ui.ai_providers WHERE id = $1", [id]);
}

// ── DB Providers ──

export async function listDBProviders(): Promise<DBProvider[]> {
  return query<DBProvider>(
    "SELECT * FROM forge_ui.db_providers ORDER BY created_at DESC"
  );
}

export async function getDBProvider(id: string): Promise<DBProvider | null> {
  return queryOne<DBProvider>(
    "SELECT * FROM forge_ui.db_providers WHERE id = $1",
    [id]
  );
}

export async function createDBProvider(input: CreateDBProviderInput): Promise<DBProvider> {
  return queryOne<DBProvider>(
    `INSERT INTO forge_ui.db_providers (name, host, port, database, username, password_encrypted, config)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
     RETURNING *`,
    [input.name, input.host, input.port || 5432, input.database, input.username, input.password || null, JSON.stringify(input.config || {})]
  ) as Promise<DBProvider>;
}

export async function updateDBProvider(id: string, input: Partial<CreateDBProviderInput & { is_active?: boolean }>): Promise<DBProvider | null> {
  const sets: string[] = [];
  const values: unknown[] = [id]; // $1 = id for WHERE clause
  let idx = 1;

  if (input.name !== undefined) { sets.push(`name = $${++idx}`); values.push(input.name); }
  if (input.host !== undefined) { sets.push(`host = $${++idx}`); values.push(input.host); }
  if (input.port !== undefined) { sets.push(`port = $${++idx}`); values.push(input.port); }
  if (input.database !== undefined) { sets.push(`database = $${++idx}`); values.push(input.database); }
  if (input.username !== undefined) { sets.push(`username = $${++idx}`); values.push(input.username); }
  if (input.password !== undefined) { sets.push(`password_encrypted = $${++idx}`); values.push(input.password); }
  if (input.is_active !== undefined) { sets.push(`is_active = $${++idx}`); values.push(input.is_active); }
  if (input.config !== undefined) { sets.push(`config = $${++idx}::jsonb`); values.push(JSON.stringify(input.config)); }

  if (sets.length === 0) return getDBProvider(id);

  sets.push(`updated_at = NOW()`);

  return queryOne<DBProvider>(
    `UPDATE forge_ui.db_providers SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
    values
  );
}

export async function deleteDBProvider(id: string): Promise<void> {
  await query("DELETE FROM forge_ui.db_providers WHERE id = $1", [id]);
}

// ── Agent Model Mapping ──

export async function listAgentMappings(): Promise<AgentModelMapping[]> {
  return query<AgentModelMapping>(
    "SELECT * FROM forge_ui.agent_model_mapping ORDER BY agent_name"
  );
}

export async function updateAgentMapping(
  agentName: string,
  input: { ai_provider_id?: string; model_id?: string; system_prompt?: string; config?: Record<string, unknown> }
): Promise<AgentModelMapping | null> {
  const sets: string[] = [];
  const values: unknown[] = [agentName]; // $1 = agentName for WHERE clause
  let idx = 1;

  if (input.ai_provider_id !== undefined) { sets.push(`ai_provider_id = $${++idx}`); values.push(input.ai_provider_id); }
  if (input.model_id !== undefined) { sets.push(`model_id = $${++idx}`); values.push(input.model_id); }
  if (input.system_prompt !== undefined) { sets.push(`system_prompt = $${++idx}`); values.push(input.system_prompt); }
  if (input.config !== undefined) { sets.push(`config = $${++idx}::jsonb`); values.push(JSON.stringify(input.config)); }

  if (sets.length === 0) return queryOne<AgentModelMapping>("SELECT * FROM forge_ui.agent_model_mapping WHERE agent_name = $1", [agentName]);

  sets.push(`updated_at = NOW()`);

  return queryOne<AgentModelMapping>(
    `UPDATE forge_ui.agent_model_mapping SET ${sets.join(', ')} WHERE agent_name = $1 RETURNING *`,
    values
  );
}

/**
 * Get the effective AI provider config for a specific agent.
 * Returns the provider details + model config merged together.
 */
export async function getAgentModelConfig(agentName: string): Promise<{
  provider: AIProvider | null;
  model_id: string;
  system_prompt: string | null;
  config: Record<string, unknown>;
} | null> {
  const mapping = await queryOne<AgentModelMapping & { provider_api_url?: string; provider_type?: string; provider_api_key?: string }>(
    `SELECT m.*, p.api_url AS provider_api_url, p.provider_type, p.api_key_encrypted AS provider_api_key
     FROM forge_ui.agent_model_mapping m
     LEFT JOIN forge_ui.ai_providers p ON p.id = m.ai_provider_id
     WHERE m.agent_name = $1`,
    [agentName]
  );

  if (!mapping) return null;

  return {
    provider: mapping.provider_api_url ? {
      id: mapping.ai_provider_id!,
      name: "",
      provider_type: mapping.provider_type!,
      api_url: mapping.provider_api_url,
      api_key_encrypted: mapping.provider_api_key ?? null,
      is_active: true,
      config: {},
      created_at: "",
      updated_at: "",
    } : null,
    model_id: mapping.model_id,
    system_prompt: mapping.system_prompt,
    config: mapping.config,
  };
}
