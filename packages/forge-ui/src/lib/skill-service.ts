import { query, queryOne } from "./db";
import type {
  Skill,
  CreateSkillInput,
  UpdateSkillInput,
  SkillScope,
} from "@/types";

class SkillService {
  /**
   * List all active skills, optionally filtered by scope.
   */
  async listSkills(scope?: SkillScope): Promise<Skill[]> {
    if (scope) {
      return query<Skill>(
        "SELECT * FROM forge_ui.skills WHERE is_active = true AND scope = $1 ORDER BY created_at DESC",
        [scope],
      );
    }
    return query<Skill>(
      "SELECT * FROM forge_ui.skills WHERE is_active = true ORDER BY created_at DESC",
    );
  }

  /**
   * Get a skill by its slug.
   */
  async getSkillBySlug(slug: string): Promise<Skill | null> {
    return queryOne<Skill>(
      "SELECT * FROM forge_ui.skills WHERE slug = $1",
      [slug],
    );
  }

  /**
   * Get a skill by its ID.
   */
  async getSkillById(id: string): Promise<Skill | null> {
    return queryOne<Skill>(
      "SELECT * FROM forge_ui.skills WHERE id = $1",
      [id],
    );
  }

  /**
   * Create a new skill.
   */
  async createSkill(input: CreateSkillInput): Promise<Skill> {
    const skill = await queryOne<Skill>(
      `INSERT INTO forge_ui.skills (name, slug, description, system_prompt, tools, scope)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)
       RETURNING *`,
      [
        input.name,
        input.slug,
        input.description ?? null,
        input.system_prompt ?? null,
        JSON.stringify(input.tools ?? []),
        input.scope ?? "global",
      ],
    );
    if (!skill) throw new Error("Failed to create skill");
    return skill;
  }

  /**
   * Update a skill identified by slug.
   */
  async updateSkill(
    slug: string,
    input: UpdateSkillInput,
  ): Promise<Skill | null> {
    const existing = await queryOne<Skill>(
      "SELECT * FROM forge_ui.skills WHERE slug = $1",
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
    if (input.tools !== undefined) {
      sets.push(`tools = $${++idx}::jsonb`);
      values.push(JSON.stringify(input.tools));
    }
    if (input.scope !== undefined) {
      sets.push(`scope = $${++idx}`);
      values.push(input.scope);
    }
    if (input.is_active !== undefined) {
      sets.push(`is_active = $${++idx}`);
      values.push(input.is_active);
    }

    if (sets.length === 0) return existing;

    sets.push(`updated_at = NOW()`);

    return queryOne<Skill>(
      `UPDATE forge_ui.skills SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
      values,
    );
  }

  /**
   * Delete a skill by slug.
   * Agent-skill links are removed via ON DELETE CASCADE.
   */
  async deleteSkill(slug: string): Promise<void> {
    const skill = await queryOne<Pick<Skill, "id">>(
      "SELECT id FROM forge_ui.skills WHERE slug = $1",
      [slug],
    );
    if (!skill) return;
    // agent_skills rows are removed by ON DELETE CASCADE
    await query("DELETE FROM forge_ui.skills WHERE id = $1", [skill.id]);
  }

  /**
   * Link a skill to an agent by resolving slugs to IDs.
   */
  async linkSkillToAgent(
    agentSlug: string,
    skillSlug: string,
  ): Promise<void> {
    const agent = await queryOne<{ id: string }>(
      "SELECT id FROM forge_ui.agents WHERE slug = $1",
      [agentSlug],
    );
    const skill = await queryOne<{ id: string }>(
      "SELECT id FROM forge_ui.skills WHERE slug = $1",
      [skillSlug],
    );
    if (!agent || !skill) {
      throw new Error(
        `Agent "${agentSlug}" or skill "${skillSlug}" not found`,
      );
    }
    await query(
      "INSERT INTO forge_ui.agent_skills (agent_id, skill_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [agent.id, skill.id],
    );
  }

  /**
   * Unlink a skill from an agent by resolving slugs to IDs.
   */
  async unlinkSkillFromAgent(
    agentSlug: string,
    skillSlug: string,
  ): Promise<void> {
    const agent = await queryOne<{ id: string }>(
      "SELECT id FROM forge_ui.agents WHERE slug = $1",
      [agentSlug],
    );
    const skill = await queryOne<{ id: string }>(
      "SELECT id FROM forge_ui.skills WHERE slug = $1",
      [skillSlug],
    );
    if (!agent || !skill) return;
    await query(
      "DELETE FROM forge_ui.agent_skills WHERE agent_id = $1 AND skill_id = $2",
      [agent.id, skill.id],
    );
  }

  /**
   * Get skills applicable to a workspace.
   * Currently returns global skills only; workspace-scoped linking is not yet in the schema.
   */
  async getWorkspaceSkills(_workspaceId: string): Promise<Skill[]> {
    return query<Skill>(
      "SELECT * FROM forge_ui.skills WHERE is_active = true AND scope = 'global' ORDER BY created_at DESC",
    );
  }
}

export const skillService = new SkillService();
