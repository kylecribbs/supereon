import { query, queryOne } from "./db";
import type {
  Agent,
  CreateAgentInput,
  UpdateAgentInput,
  Skill,
} from "@/types";

class AgentRegistry {
  /**
   * List all active agents, optionally filtered by mode.
   */
  async listAgents(mode?: "primary" | "subagent"): Promise<Agent[]> {
    if (mode) {
      return query<Agent>(
        "SELECT * FROM forge_ui.agents WHERE is_active = true AND mode = $1 ORDER BY created_at DESC",
        [mode],
      );
    }
    return query<Agent>(
      "SELECT * FROM forge_ui.agents WHERE is_active = true ORDER BY created_at DESC",
    );
  }

  /**
   * Get a single agent by slug, with resolved skills and tools.
   */
  async getAgentBySlug(slug: string): Promise<Agent | null> {
    const agent = await queryOne<Agent>(
      "SELECT * FROM forge_ui.agents WHERE slug = $1",
      [slug],
    );
    if (!agent) return null;
    return this.enrichAgent(agent);
  }

  /**
   * Get a single agent by ID, with resolved skills and tools.
   */
  async getAgentById(id: string): Promise<Agent | null> {
    const agent = await queryOne<Agent>(
      "SELECT * FROM forge_ui.agents WHERE id = $1",
      [id],
    );
    if (!agent) return null;
    return this.enrichAgent(agent);
  }

  /**
   * Create a new agent, optionally linking skills by slug.
   */
  async createAgent(input: CreateAgentInput): Promise<Agent> {
    const created = await queryOne<Agent>(
      `INSERT INTO forge_ui.agents (name, slug, description, system_prompt, model_id, ai_provider_id, config, mode)
       VALUES ($1, $2, $3, $4, $5, $6::uuid, $7::jsonb, $8)
       RETURNING *`,
      [
        input.name,
        input.slug,
        input.description ?? null,
        input.system_prompt,
        input.model_id ?? null,
        input.ai_provider_id ?? null,
        JSON.stringify(input.config ?? {}),
        input.mode ?? "subagent",
      ],
    );
    if (!created) throw new Error("Failed to create agent");

    // Link skills if provided
    if (input.skill_slugs?.length) {
      for (const skillSlug of input.skill_slugs) {
        const skill = await queryOne<{ id: string }>(
          "SELECT id FROM forge_ui.skills WHERE slug = $1",
          [skillSlug],
        );
        if (skill) {
          await query(
            "INSERT INTO forge_ui.agent_skills (agent_id, skill_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
            [created.id, skill.id],
          );
        }
      }
    }

    return this.enrichAgent(created);
  }

  /**
   * Update an existing agent identified by slug.
   * If skill_slugs is provided, the agent's skill links are fully replaced.
   */
  async updateAgent(
    slug: string,
    input: UpdateAgentInput,
  ): Promise<Agent | null> {
    const existing = await queryOne<Agent>(
      "SELECT * FROM forge_ui.agents WHERE slug = $1",
      [slug],
    );
    if (!existing) return null;

    const sets: string[] = [];
    const values: unknown[] = [existing.id]; // $1 = id for WHERE
    let idx = 1;

    if (input.name !== undefined) {
      sets.push(`name = $${++idx}`);
      values.push(input.name);
    }
    if (input.slug !== undefined) {
      sets.push(`slug = $${++idx}`);
      values.push(input.slug);
    }
    if (input.description !== undefined) {
      sets.push(`description = $${++idx}`);
      values.push(input.description);
    }
    if (input.system_prompt !== undefined) {
      sets.push(`system_prompt = $${++idx}`);
      values.push(input.system_prompt);
    }
    if (input.model_id !== undefined) {
      sets.push(`model_id = $${++idx}`);
      values.push(input.model_id);
    }
    if (input.ai_provider_id !== undefined) {
      sets.push(`ai_provider_id = $${++idx}::uuid`);
      values.push(input.ai_provider_id);
    }
    if (input.config !== undefined) {
      sets.push(`config = $${++idx}::jsonb`);
      values.push(JSON.stringify(input.config));
    }
    if (input.mode !== undefined) {
      sets.push(`mode = $${++idx}`);
      values.push(input.mode);
    }
    if (input.is_active !== undefined) {
      sets.push(`is_active = $${++idx}`);
      values.push(input.is_active);
    }

    let updated: Agent;

    if (sets.length === 0) {
      updated = existing;
    } else {
      sets.push(`updated_at = NOW()`);
      const result = await queryOne<Agent>(
        `UPDATE forge_ui.agents SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
        values,
      );
      if (!result) return null;
      updated = result;
    }

    // Handle skill link replacement if skill_slugs is provided
    if (input.skill_slugs !== undefined) {
      await query("DELETE FROM forge_ui.agent_skills WHERE agent_id = $1", [
        updated.id,
      ]);
      for (const skillSlug of input.skill_slugs) {
        const skill = await queryOne<{ id: string }>(
          "SELECT id FROM forge_ui.skills WHERE slug = $1",
          [skillSlug],
        );
        if (skill) {
          await query(
            "INSERT INTO forge_ui.agent_skills (agent_id, skill_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
            [updated.id, skill.id],
          );
        }
      }
    }

    return this.enrichAgent(updated);
  }

  /**
   * Delete an agent by slug. Built-in agents cannot be deleted.
   */
  async deleteAgent(slug: string): Promise<void> {
    const agent = await queryOne<Pick<Agent, "id" | "is_builtin">>(
      "SELECT id, is_builtin FROM forge_ui.agents WHERE slug = $1",
      [slug],
    );
    if (!agent) return;
    if (agent.is_builtin) {
      throw new Error("Cannot delete built-in agent");
    }
    await query("DELETE FROM forge_ui.agents WHERE id = $1", [agent.id]);
  }

  /**
   * Resolve all active skills linked to an agent.
   */
  async resolveAgentSkills(agentId: string): Promise<Skill[]> {
    return query<Skill>(
      `SELECT s.* FROM forge_ui.skills s
       JOIN forge_ui.agent_skills aus ON aus.skill_id = s.id
       WHERE aus.agent_id = $1 AND s.is_active = true
       ORDER BY s.created_at`,
      [agentId],
    );
  }

  /**
   * Build the combined tool set for an agent (union of all skill tools).
   */
  async getAgentTools(agentSlug: string): Promise<string[]> {
    const agent = await queryOne<Pick<Agent, "id">>(
      "SELECT id FROM forge_ui.agents WHERE slug = $1",
      [agentSlug],
    );
    if (!agent) return [];
    const skills = await this.resolveAgentSkills(agent.id);
    return this.mergeSkillTools(skills);
  }

  /**
   * Build the combined system prompt for an agent (base + all skill prompts).
   */
  async getAgentSystemPrompt(agentSlug: string): Promise<string> {
    const agent = await queryOne<Pick<Agent, "id" | "system_prompt">>(
      "SELECT id, system_prompt FROM forge_ui.agents WHERE slug = $1",
      [agentSlug],
    );
    if (!agent) return "";

    const skills = await this.resolveAgentSkills(agent.id);
    const parts: string[] = [agent.system_prompt];
    for (const skill of skills) {
      if (skill.system_prompt) {
        parts.push(skill.system_prompt);
      }
    }
    return parts.join("\n\n");
  }

  /**
   * Get the effective model config for an agent.
   * Merges: agent config -> provider config -> defaults.
   */
  async getAgentModelConfig(agentSlug: string): Promise<{
    modelId: string;
    provider: {
      provider_type: string;
      api_url: string;
      api_key_encrypted: string | null;
    } | null;
    temperature: number;
    maxTokens: number;
    maxSteps: number;
    /** The model's context window (total input + output tokens). Used for compaction triggers. */
    contextWindow: number;
  }> {
    const row = await queryOne<{
      model_id: string | null;
      ai_provider_id: string | null;
      config: Record<string, unknown>;
      provider_type: string | null;
      api_url: string | null;
      api_key_encrypted: string | null;
      provider_config: Record<string, unknown> | null;
    }>(
      `SELECT a.model_id, a.ai_provider_id, a.config,
              p.provider_type, p.api_url, p.api_key_encrypted, p.config as provider_config
       FROM forge_ui.agents a
       LEFT JOIN forge_ui.ai_providers p ON p.id = a.ai_provider_id
       WHERE a.slug = $1`,
      [agentSlug],
    );

    const defaults = {
      modelId: "gpt-4o",
      temperature: 0.3,
      maxTokens: 4096,
      maxSteps: 10,
      contextWindow: 128000,
    };

    if (!row) {
      return { ...defaults, provider: await this.getDefaultProvider() };
    }

    const config = (row.config ?? {}) as Record<string, unknown>;
    const providerConfig = (row.provider_config ?? {}) as Record<string, unknown>;

    // Fallback chain: agent's linked provider → first active global provider
    const provider = row.api_url
      ? {
          provider_type: row.provider_type!,
          api_url: row.api_url,
          api_key_encrypted: row.api_key_encrypted,
        }
      : await this.getDefaultProvider();

    // Context window resolution:
    // 1. Agent config context_window
    // 2. Provider config context_window
    // 3. Default (128K)
    const contextWindow =
      typeof config.context_window === "number" && config.context_window > 0
        ? config.context_window
        : typeof providerConfig.context_window === "number" && providerConfig.context_window > 0
          ? providerConfig.context_window
          : defaults.contextWindow;

    return {
      modelId: row.model_id || defaults.modelId,
      provider,
      temperature:
        typeof config.temperature === "number"
          ? config.temperature
          : defaults.temperature,
      maxTokens:
        typeof config.max_tokens === "number"
          ? config.max_tokens
          : defaults.maxTokens,
      maxSteps:
        typeof config.max_steps === "number"
          ? config.max_steps
          : defaults.maxSteps,
      contextWindow,
    };
  }

  // ── Private helpers ──

  /**
   * Get the first active AI provider as a default fallback.
   */
  private async getDefaultProvider(): Promise<{
    provider_type: string;
    api_url: string;
    api_key_encrypted: string | null;
  } | null> {
    const row = await queryOne<{
      provider_type: string;
      api_url: string;
      api_key_encrypted: string | null;
    }>(
      `SELECT provider_type, api_url, api_key_encrypted
       FROM forge_ui.ai_providers
       WHERE is_active = true
       ORDER BY created_at ASC
       LIMIT 1`,
    );
    return row ?? null;
  }

  /**
   * Enrich an agent row with resolved skills and merged tools.
   */
  private async enrichAgent(agent: Agent): Promise<Agent> {
    const skills = await this.resolveAgentSkills(agent.id);
    const tools = this.mergeSkillTools(skills);
    return { ...agent, skills, tools };
  }

  /**
   * Merge all tool arrays from a set of skills into a unique list.
   */
  private mergeSkillTools(skills: Skill[]): string[] {
    const toolSet = new Set<string>();
    for (const skill of skills) {
      const tools = Array.isArray(skill.tools) ? skill.tools : [];
      for (const tool of tools) {
        toolSet.add(tool);
      }
    }
    return Array.from(toolSet);
  }
}

export const agentRegistry = new AgentRegistry();
