/**
 * Step Executor
 *
 * Executes plan steps sequentially by managing the lifecycle of each step:
 * begin → execute (delegated to caller) → complete/checkpoint → advance.
 *
 * This is a service (not an engine). It does NOT directly call the AI engine.
 * Instead it emits OrchestratorEvents for SSE streaming and returns context
 * objects so the caller (AI engine / orchestrator loop) knows what to execute.
 *
 * The caller drives execution:
 *   1. startPlan()      — loads plan, returns first step context
 *   2. beginStep()      — marks step in_progress, returns events to emit
 *   3. caller executes  — performs the actual work (tool calls, sub-agent)
 *   4. completeStep()   — persists result, checkpoints, advances to next step
 *   5. failStep()       — marks step as failed on error
 */

import { particlesService } from "@/lib/particles-service";
import type {
  ParticlePlan,
  ParticleStep,
  OrchestratorEvent,
} from "@/types";

export class StepExecutor {
  /**
   * Start executing a plan.
   *
   * Loads the plan via resumeFromLastCheckpoint (which finds the next pending
   * step) and transitions the plan from 'draft' to 'in_progress' if needed.
   *
   * Does NOT auto-execute — the caller drives execution via beginStep(),
   * completeStep(), and failStep().
   */
  async startPlan(
    planId: string,
  ): Promise<{
    plan: ParticlePlan;
    currentStep: ParticleStep | null;
    progress: {
      total: number;
      completed: number;
      failed: number;
      pending: number;
      inProgress: number;
    };
  }> {
    const { plan, nextStep } =
      await particlesService.resumeFromLastCheckpoint(planId);

    // Transition from draft to in_progress on first execution
    if (plan.status === "draft") {
      const updated = await particlesService.updatePlanStatus(
        planId,
        "in_progress",
      );
      if (updated) {
        plan.status = updated.status;
        plan.updated_at = updated.updated_at;
      }
    }

    const progress = await particlesService.getPlanProgress(planId);

    return {
      plan,
      currentStep: nextStep,
      progress,
    };
  }

  /**
   * Mark a step as in-progress.
   *
   * Persists the status update and returns the step context along with
   * an OrchestratorEvent array that the caller should yield over SSE.
   */
  async beginStep(
    stepId: string,
  ): Promise<{
    step: ParticleStep;
    events: OrchestratorEvent[];
  }> {
    const step = await particlesService.updateStep(stepId, {
      status: "in_progress",
    });
    if (!step) {
      throw new Error(`Step not found: ${stepId}`);
    }

    const events: OrchestratorEvent[] = [
      {
        type: "step_update",
        data: {
          id: stepId,
          status: "in_progress",
          title: step.title,
          planId: step.plan_id,
        },
      },
    ];

    return { step, events };
  }

  /**
   * Complete a step with results.
   *
   * Persists the result summary, file changes, and optional checkpoint data.
   * Then checkpoints progress by looking for the next pending step.
   * If no steps remain, marks the plan as completed.
   *
   * Returns the next step to execute (if any), updated progress counters,
   * a flag indicating whether the plan is fully done, and events to emit.
   */
  async completeStep(
    stepId: string,
    result: {
      summary: string;
      fileChanges?: Array<{
        path: string;
        action: "create" | "edit" | "delete";
      }>;
      checkpointData?: Record<string, unknown>;
    },
  ): Promise<{
    nextStep: ParticleStep | null;
    progress: {
      total: number;
      completed: number;
      failed: number;
      pending: number;
      inProgress: number;
    };
    planCompleted: boolean;
    events: OrchestratorEvent[];
  }> {
    // Load the step first to get its plan_id
    const step = await particlesService.getStep(stepId);
    if (!step) {
      throw new Error(`Step not found: ${stepId}`);
    }

    const planId = step.plan_id;

    // Persist the completion — particlesService.completeStep handles
    // setting status='completed', started_at/ completed_at timestamps,
    // and storing file_changes / checkpoint_data as JSONB.
    await particlesService.completeStep(
      stepId,
      result.summary,
      result.fileChanges,
      result.checkpointData,
    );

    // Advance to the next pending step
    const nextStep = await particlesService.getNextPendingStep(planId);
    const progress = await particlesService.getPlanProgress(planId);

    // Build the step_update event
    const events: OrchestratorEvent[] = [
      {
        type: "step_update",
        data: {
          id: stepId,
          status: "completed",
          result_summary: result.summary,
        },
      },
    ];

    // If there are no more pending steps and nothing actively running,
    // mark the plan as completed
    let planCompleted = false;
    if (!nextStep && progress.pending === 0 && progress.inProgress === 0) {
      const updatedPlan = await particlesService.updatePlanStatus(
        planId,
        "completed",
      );
      if (updatedPlan) {
        events.push({
          type: "plan_update",
          data: { plan: updatedPlan, progress },
        });
      }
      planCompleted = true;
    }

    return { nextStep, progress, planCompleted, events };
  }

  /**
   * Mark a step as failed.
   *
   * Persists the failure with the error message and returns events to emit.
   * The caller is responsible for deciding whether to abort the plan or
   * attempt recovery.
   */
  async failStep(
    stepId: string,
    error: string,
  ): Promise<{
    events: OrchestratorEvent[];
  }> {
    const step = await particlesService.updateStep(stepId, {
      status: "failed",
      result_summary: error,
    });
    if (!step) {
      throw new Error(`Step not found: ${stepId}`);
    }

    const events: OrchestratorEvent[] = [
      {
        type: "step_update",
        data: {
          id: stepId,
          status: "failed",
          result_summary: error,
        },
      },
    ];

    return { events };
  }
}

/** Singleton instance for convenience throughout the application. */
export const stepExecutor = new StepExecutor();
