/**
 * Particles Service
 *
 * Manages plans and their steps (particles) stored in PostgreSQL.
 * Plans represent objectives/goals for a workspace; steps are the
 * individual checkpoints within a plan. Supports resumable execution,
 * hierarchy (parent-child steps), checkpoint data, and progress tracking.
 */

import { query, queryOne, transaction } from "@/lib/db";
import type {
  ParticlePlan,
  ParticleStep,
  PlanStatus,
  CreatePlanInput,
  CreateStepInput,
  UpdateStepInput,
} from "@/types";

class ParticlesService {
  // ── Plans ──

  /**
   * Create a new plan, optionally with initial steps, inside a transaction.
   */
  async createPlan(
    workspaceId: string,
    input: CreatePlanInput,
    userId?: string,
    sessionId?: string,
  ): Promise<ParticlePlan> {
    return transaction(async (client) => {
      const planResult = await client.query<ParticlePlan>(
        `INSERT INTO forge_ui.particle_plans
           (workspace_id, session_id, title, description, status, source, parent_plan_id, metadata, created_by)
         VALUES ($1, $2::uuid, $3, $4, 'draft', $5, $6::uuid, $7::jsonb, $8::uuid)
         RETURNING *`,
        [
          workspaceId,
          sessionId ?? null,
          input.title,
          input.description ?? null,
          input.source ?? "user",
          input.parent_plan_id ?? null,
          JSON.stringify(input.metadata ?? {}),
          userId ?? null,
        ],
      );
      const plan = planResult.rows[0];
      if (!plan) throw new Error("Failed to create plan");

      // Insert initial steps if provided
      if (input.steps && input.steps.length > 0) {
        const steps: ParticleStep[] = [];
        for (let i = 0; i < input.steps.length; i++) {
          const stepInput = input.steps[i]!;
          const stepResult = await client.query<ParticleStep>(
            `INSERT INTO forge_ui.particle_steps
               (plan_id, title, description, status, sort_order, agent_slug, parent_step_id)
             VALUES ($1, $2, $3, 'pending', $4, $5, $6::uuid)
             RETURNING *`,
            [
              plan.id,
              stepInput.title,
              stepInput.description ?? null,
              stepInput.sort_order ?? i,
              stepInput.agent_slug ?? null,
              stepInput.parent_step_id ?? null,
            ],
          );
          steps.push(stepResult.rows[0]!);
        }
        plan.steps = steps;
      } else {
        plan.steps = [];
      }

      return plan;
    });
  }

  /**
   * Get a single plan by ID, including its steps with hierarchy built.
   */
  async getPlan(planId: string): Promise<ParticlePlan | null> {
    const plan = await queryOne<ParticlePlan>(
      "SELECT * FROM forge_ui.particle_plans WHERE id = $1",
      [planId],
    );
    if (!plan) return null;

    const steps = await this.listSteps(planId);
    plan.steps = steps;
    return plan;
  }

  /**
   * List plans for a workspace, optionally filtered by status.
   * Returns plans ordered by most recently updated first.
   */
  async listPlans(
    workspaceId: string,
    status?: PlanStatus,
  ): Promise<ParticlePlan[]> {
    if (status) {
      return query<ParticlePlan>(
        `SELECT * FROM forge_ui.particle_plans
         WHERE workspace_id = $1 AND status = $2
         ORDER BY updated_at DESC`,
        [workspaceId, status],
      );
    }
    return query<ParticlePlan>(
      `SELECT * FROM forge_ui.particle_plans
       WHERE workspace_id = $1
       ORDER BY updated_at DESC`,
      [workspaceId],
    );
  }

  /**
   * Update the status of a plan. Returns the updated plan or null if not found.
   */
  async updatePlanStatus(
    planId: string,
    status: PlanStatus,
  ): Promise<ParticlePlan | null> {
    return queryOne<ParticlePlan>(
      `UPDATE forge_ui.particle_plans
       SET status = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [status, planId],
    );
  }

  /**
   * Delete a plan and all its steps (cascading).
   */
  async deletePlan(planId: string): Promise<void> {
    await query("DELETE FROM forge_ui.particle_plans WHERE id = $1", [planId]);
  }

  // ── Steps ──

  /**
   * Add a single step to a plan.
   * Auto-computes sort_order as next available if not provided.
   */
  async addStep(planId: string, input: CreateStepInput): Promise<ParticleStep> {
    let sortOrder = input.sort_order;
    if (sortOrder === undefined || sortOrder === null) {
      const maxRow = await queryOne<{ max_sort: number | null }>(
        "SELECT MAX(sort_order) as max_sort FROM forge_ui.particle_steps WHERE plan_id = $1",
        [planId],
      );
      sortOrder = (maxRow?.max_sort ?? -1) + 1;
    }

    const step = await queryOne<ParticleStep>(
      `INSERT INTO forge_ui.particle_steps
         (plan_id, title, description, status, sort_order, agent_slug, parent_step_id)
       VALUES ($1, $2, $3, 'pending', $4, $5, $6::uuid)
       RETURNING *`,
      [
        planId,
        input.title,
        input.description ?? null,
        sortOrder,
        input.agent_slug ?? null,
        input.parent_step_id ?? null,
      ],
    );
    if (!step) throw new Error("Failed to create step");
    return step;
  }

  /**
   * Batch add steps to a plan inside a transaction.
   */
  async addSteps(
    planId: string,
    inputs: CreateStepInput[],
  ): Promise<ParticleStep[]> {
    if (inputs.length === 0) return [];

    return transaction(async (client) => {
      // Determine starting sort order
      const maxResult = await client.query<{ max_sort: number | null }>(
        "SELECT MAX(sort_order) as max_sort FROM forge_ui.particle_steps WHERE plan_id = $1",
        [planId],
      );
      let nextSort = (maxResult.rows[0]?.max_sort ?? -1) + 1;

      const results: ParticleStep[] = [];
      for (const input of inputs) {
        const sortOrder = input.sort_order ?? nextSort;
        const stepResult = await client.query<ParticleStep>(
          `INSERT INTO forge_ui.particle_steps
             (plan_id, title, description, status, sort_order, agent_slug, parent_step_id)
           VALUES ($1, $2, $3, 'pending', $4, $5, $6::uuid)
           RETURNING *`,
          [
            planId,
            input.title,
            input.description ?? null,
            sortOrder,
            input.agent_slug ?? null,
            input.parent_step_id ?? null,
          ],
        );
        if (!stepResult.rows[0]) {
          throw new Error("Failed to create step");
        }
        results.push(stepResult.rows[0]);
        nextSort = sortOrder + 1;
      }
      return results;
    });
  }

  /**
   * Update a step. Automatically sets started_at when transitioning to
   * 'in_progress' and completed_at when transitioning to a terminal status
   * ('completed', 'failed', 'skipped', 'cancelled').
   */
  async updateStep(
    stepId: string,
    input: UpdateStepInput,
  ): Promise<ParticleStep | null> {
    const sets: string[] = [];
    const values: unknown[] = [];

    if (input.title !== undefined) {
      sets.push(`title = $${values.length + 1}`);
      values.push(input.title);
    }
    if (input.description !== undefined) {
      sets.push(`description = $${values.length + 1}`);
      values.push(input.description);
    }
    if (input.status !== undefined) {
      sets.push(`status = $${values.length + 1}`);
      values.push(input.status);

      // Auto-set timestamps based on status transition
      if (input.status === "in_progress") {
        sets.push("started_at = COALESCE(started_at, NOW())");
      } else if (
        ["completed", "failed", "skipped", "cancelled"].includes(input.status)
      ) {
        sets.push("completed_at = COALESCE(completed_at, NOW())");
      }
    }
    if (input.agent_slug !== undefined) {
      sets.push(`agent_slug = $${values.length + 1}`);
      values.push(input.agent_slug);
    }
    if (input.result_summary !== undefined) {
      sets.push(`result_summary = $${values.length + 1}`);
      values.push(input.result_summary);
    }
    if (input.file_changes !== undefined) {
      sets.push(`file_changes = $${values.length + 1}::jsonb`);
      values.push(JSON.stringify(input.file_changes));
    }
    if (input.checkpoint_data !== undefined) {
      sets.push(`checkpoint_data = $${values.length + 1}::jsonb`);
      values.push(JSON.stringify(input.checkpoint_data));
    }

    if (sets.length === 0) {
      return this.getStep(stepId);
    }

    sets.push("updated_at = NOW()");
    values.push(stepId);

    return queryOne<ParticleStep>(
      `UPDATE forge_ui.particle_steps SET ${sets.join(", ")} WHERE id = $${values.length} RETURNING *`,
      values,
    );
  }

  /**
   * Get a single step by ID.
   */
  async getStep(stepId: string): Promise<ParticleStep | null> {
    return queryOne<ParticleStep>(
      "SELECT * FROM forge_ui.particle_steps WHERE id = $1",
      [stepId],
    );
  }

  /**
   * List all steps for a plan, ordered by sort_order, with
   * parent-child hierarchy built into the result.
   */
  async listSteps(planId: string): Promise<ParticleStep[]> {
    const steps = await query<ParticleStep>(
      "SELECT * FROM forge_ui.particle_steps WHERE plan_id = $1 ORDER BY sort_order ASC",
      [planId],
    );
    return this.buildStepHierarchy(steps);
  }

  /**
   * Find the next pending step for a plan (lowest sort_order with status 'pending').
   */
  async getNextPendingStep(planId: string): Promise<ParticleStep | null> {
    return queryOne<ParticleStep>(
      `SELECT * FROM forge_ui.particle_steps
       WHERE plan_id = $1 AND status = 'pending'
       ORDER BY sort_order ASC
       LIMIT 1`,
      [planId],
    );
  }

  /**
   * Mark a step as completed with its result summary, file changes, and
   * optional checkpoint data. Auto-sets timestamps.
   */
  async completeStep(
    stepId: string,
    resultSummary: string,
    fileChanges?: Array<{ path: string; action: string }>,
    checkpointData?: Record<string, unknown>,
  ): Promise<ParticleStep | null> {
    return queryOne<ParticleStep>(
      `UPDATE forge_ui.particle_steps
       SET status = 'completed',
           result_summary = $1,
           file_changes = $2::jsonb,
           checkpoint_data = $3::jsonb,
           started_at = COALESCE(started_at, NOW()),
           completed_at = COALESCE(completed_at, NOW()),
           updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [
        resultSummary,
        JSON.stringify(fileChanges ?? []),
        JSON.stringify(checkpointData ?? {}),
        stepId,
      ],
    );
  }

  /**
   * Get plan progress statistics: total, completed, failed, pending, in_progress counts.
   */
  async getPlanProgress(
    planId: string,
  ): Promise<{
    total: number;
    completed: number;
    failed: number;
    pending: number;
    inProgress: number;
  }> {
    const rows = await query<{ status: string; count: number }>(
      `SELECT status, COUNT(*)::int as count
       FROM forge_ui.particle_steps
       WHERE plan_id = $1
       GROUP BY status`,
      [planId],
    );

    const counts: Record<string, number> = {};
    for (const row of rows) {
      counts[row.status] = row.count;
    }

    return {
      total: rows.reduce((sum, r) => sum + r.count, 0),
      completed: counts["completed"] ?? 0,
      failed: counts["failed"] ?? 0,
      pending: counts["pending"] ?? 0,
      inProgress: counts["in_progress"] ?? 0,
    };
  }

  // ── Resumption ──

  /**
   * Find the most recent in_progress plan for a workspace that still has
   * pending steps — suitable for resumption.
   */
  async findResumablePlan(
    workspaceId: string,
  ): Promise<ParticlePlan | null> {
    const plan = await queryOne<ParticlePlan>(
      `SELECT p.* FROM forge_ui.particle_plans p
       WHERE p.workspace_id = $1
         AND p.status = 'in_progress'
         AND EXISTS (
           SELECT 1 FROM forge_ui.particle_steps s
           WHERE s.plan_id = p.id AND s.status = 'pending'
         )
       ORDER BY p.updated_at DESC
       LIMIT 1`,
      [workspaceId],
    );
    if (!plan) return null;

    const steps = await this.listSteps(plan.id);
    plan.steps = steps;
    return plan;
  }

  /**
   * Resume a plan from its last checkpoint. Returns the plan with full step
   * hierarchy, the next step to execute (if any), and all completed steps.
   */
  async resumeFromLastCheckpoint(
    planId: string,
  ): Promise<{
    plan: ParticlePlan;
    nextStep: ParticleStep | null;
    completedSteps: ParticleStep[];
  }> {
    const plan = await this.getPlan(planId);
    if (!plan) {
      throw new Error(`Plan not found: ${planId}`);
    }

    const nextStep = await this.getNextPendingStep(planId);

    const completedRows = await query<ParticleStep>(
      `SELECT * FROM forge_ui.particle_steps
       WHERE plan_id = $1 AND status = 'completed'
       ORDER BY sort_order ASC`,
      [planId],
    );

    return {
      plan,
      nextStep,
      completedSteps: this.buildStepHierarchy(completedRows),
    };
  }

  // ── Private Helpers ──

  /**
   * Build a parent-child hierarchy from a flat list of steps.
   * Steps with no parent_step_id become root-level steps.
   */
  private buildStepHierarchy(steps: ParticleStep[]): ParticleStep[] {
    if (steps.length === 0) return [];

    const stepMap = new Map<string, ParticleStep>();
    const rootSteps: ParticleStep[] = [];

    // Initialize map with children arrays
    for (const step of steps) {
      stepMap.set(step.id, { ...step, children: [] });
    }

    // Assign children to parents
    for (const step of stepMap.values()) {
      if (step.parent_step_id && stepMap.has(step.parent_step_id)) {
        const parent = stepMap.get(step.parent_step_id)!;
        parent.children!.push(step);
      } else {
        rootSteps.push(step);
      }
    }

    // Sort children within each parent by sort_order
    for (const step of stepMap.values()) {
      if (step.children && step.children.length > 0) {
        step.children.sort((a, b) => a.sort_order - b.sort_order);
      }
    }

    return rootSteps;
  }
}

export const particlesService = new ParticlesService();
