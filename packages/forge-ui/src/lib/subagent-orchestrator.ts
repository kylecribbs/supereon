import { query, queryOne } from "@/lib/db";
import { agentRegistry } from "@/lib/agent-registry";
import { AIEngine } from "@/lib/ai-engine";
import type { AgentRun, CreateAgentRunInput, OrchestratorEvent } from "@/types";

// ── Types ──

export interface SubagentSpawnRequest {
  sessionId: string;
  agentSlug: string;
  prompt: string;
  parentRunId?: string;
  workspaceId: string;
  userId: string;
  workspaceSlug: string;
  agentUrl: string | null;
  agentToken?: string;
}

// ── Subagent Orchestrator ──

export class SubagentOrchestrator {
  /**
   * Create a new agent run record in the DB.
   * Resolves the agent by slug and inserts the run row.
   */
  async createRun(input: CreateAgentRunInput): Promise<AgentRun> {
    const agent = await agentRegistry.getAgentBySlug(input.agent_slug);
    if (!agent) {
      throw new Error(`Agent not found: ${input.agent_slug}`);
    }

    const run = await queryOne<AgentRun>(
      `INSERT INTO forge_ui.agent_runs (session_id, agent_id, parent_run_id, status)
       VALUES ($1, $2, $3, 'running')
       RETURNING *`,
      [input.session_id, agent.id, input.parent_run_id ?? null],
    );

    if (!run) {
      throw new Error("Failed to create agent run");
    }

    // Attach the resolved agent
    return { ...run, agent };
  }

  /**
   * Spawn a subagent: create run, execute via AIEngine, collect results.
   * Yields OrchestratorEvents for SSE streaming.
   */
  async *spawn(
    request: SubagentSpawnRequest,
  ): AsyncGenerator<OrchestratorEvent> {
    // 1. Resolve the agent
    const agent = await agentRegistry.getAgentBySlug(request.agentSlug);
    if (!agent) {
      yield {
        type: "error",
        data: { message: `Agent not found: ${request.agentSlug}` },
      };
      return;
    }

    // 2. Create the run record
    let run: AgentRun;
    try {
      run = await this.createRun({
        session_id: request.sessionId,
        agent_slug: request.agentSlug,
        parent_run_id: request.parentRunId,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to create agent run";
      yield { type: "error", data: { message } };
      return;
    }

    // 3. Yield agent_switch event
    yield {
      type: "agent_switch",
      data: {
        agent: agent.name,
        agentSlug: agent.slug,
      },
    };

    // 4. Create a temporary AIEngine instance configured for this subagent
    const engine = new AIEngine({
      workspaceId: request.workspaceId,
      sessionId: request.sessionId,
      userId: request.userId,
      workspaceSlug: request.workspaceSlug,
      agentUrl: request.agentUrl,
      agentToken: request.agentToken,
    });

    // 5. Process the prompt and forward all stream events
    let fullResponse = "";
    let totalTokens = 0;
    try {
      for await (const event of engine.processMessage(request.prompt)) {
        // Forward engine events as orchestrator events
        yield event as OrchestratorEvent;

        // Accumulate response text from token events
        if (event.type === "token") {
          const data = event.data as { content?: string };
          if (data?.content) {
            fullResponse += data.content;
          }
        }

        // Capture token usage from done events if available
        if (event.type === "done") {
          const data = event.data as { tokens_used?: number };
          if (data?.tokens_used) {
            totalTokens = data.tokens_used;
          }
        }
      }

      // 6. Mark run as completed
      const summary =
        fullResponse.length > 500
          ? fullResponse.slice(0, 500) + "..."
          : fullResponse || "Subagent completed successfully";

      await this.completeRun(run.id, summary, totalTokens);

      // 7. Yield subagent_result event
      yield {
        type: "subagent_result",
        data: {
          runId: run.id,
          agentSlug: agent.slug,
          summary,
        },
      };
    } catch (err) {
      // 8. On error, mark run as failed
      const message =
        err instanceof Error ? err.message : "Subagent execution failed";
      await this.failRun(run.id, message);

      yield {
        type: "error",
        data: { message: `Subagent ${agent.slug} failed: ${message}` },
      };
    }
  }

  /**
   * Get all runs for a session, organized into a parent-child hierarchy.
   * Top-level runs (no parent) are returned, with children nested.
   */
  async getSessionRuns(sessionId: string): Promise<AgentRun[]> {
    const runs = await query<AgentRun>(
      `SELECT ar.*, a.name as agent_name, a.slug as agent_slug, a.description as agent_description
       FROM forge_ui.agent_runs ar
       JOIN forge_ui.agents a ON a.id = ar.agent_id
       WHERE ar.session_id = $1
       ORDER BY ar.started_at ASC`,
      [sessionId],
    );

    // Build a map for quick lookup and attach agent info
    const runMap = new Map<string, AgentRun>();
    for (const run of runs) {
      runMap.set(run.id, {
        ...run,
        agent: {
          id: run.agent_id,
          name: (run as any).agent_name,
          slug: (run as any).agent_slug,
          description: (run as any).agent_description,
        } as any,
        children: [],
      });
    }

    // Build parent-child hierarchy
    const rootRuns: AgentRun[] = [];
    for (const [, run] of runMap) {
      if (run.parent_run_id && runMap.has(run.parent_run_id)) {
        const parent = runMap.get(run.parent_run_id)!;
        parent.children = parent.children ?? [];
        parent.children.push(run);
      } else {
        rootRuns.push(run);
      }
    }

    return rootRuns;
  }

  /**
   * Get a single run by ID, with agent info resolved.
   */
  async getRun(runId: string): Promise<AgentRun | null> {
    const run = await queryOne<AgentRun>(
      `SELECT ar.*, a.name as agent_name, a.slug as agent_slug, a.description as agent_description
       FROM forge_ui.agent_runs ar
       JOIN forge_ui.agents a ON a.id = ar.agent_id
       WHERE ar.id = $1`,
      [runId],
    );

    if (!run) return null;

    return {
      ...run,
      agent: {
        id: run.agent_id,
        name: (run as any).agent_name,
        slug: (run as any).agent_slug,
        description: (run as any).agent_description,
      } as any,
    };
  }

  /**
   * Mark a run as completed with a result summary.
   */
  async completeRun(
    runId: string,
    resultSummary: string,
    tokensUsed?: number,
    cost?: number,
  ): Promise<void> {
    await query(
      `UPDATE forge_ui.agent_runs
       SET status = 'completed',
           completed_at = NOW(),
           result_summary = $1,
           tokens_used = $2,
           cost = $3
       WHERE id = $4`,
      [resultSummary, tokensUsed ?? 0, cost ?? 0, runId],
    );
  }

  /**
   * Mark a run as failed with an error message.
   */
  async failRun(runId: string, error: string): Promise<void> {
    await query(
      `UPDATE forge_ui.agent_runs
       SET status = 'failed',
           completed_at = NOW(),
           result_summary = $1
       WHERE id = $2`,
      [error, runId],
    );
  }

  /**
   * Cancel a running subagent and all its children recursively.
   * Children are cancelled first (depth-first), then the parent.
   */
  async cancelRun(runId: string): Promise<void> {
    // Find all direct children that are still running
    const children = await query<Pick<AgentRun, "id">>(
      `SELECT id FROM forge_ui.agent_runs
       WHERE parent_run_id = $1 AND status = 'running'`,
      [runId],
    );

    // Recursively cancel children first
    for (const child of children) {
      await this.cancelRun(child.id);
    }

    // Cancel this run
    await query(
      `UPDATE forge_ui.agent_runs
       SET status = 'cancelled',
           completed_at = NOW()
       WHERE id = $1 AND status = 'running'`,
      [runId],
    );
  }

  /**
   * Get all active (running) runs for a session.
   */
  async getActiveRuns(sessionId: string): Promise<AgentRun[]> {
    const runs = await query<AgentRun>(
      `SELECT ar.*, a.name as agent_name, a.slug as agent_slug
       FROM forge_ui.agent_runs ar
       JOIN forge_ui.agents a ON a.id = ar.agent_id
       WHERE ar.session_id = $1 AND ar.status = 'running'
       ORDER BY ar.started_at DESC`,
      [sessionId],
    );

    return runs.map((run) => ({
      ...run,
      agent: {
        id: run.agent_id,
        name: (run as any).agent_name,
        slug: (run as any).agent_slug,
      } as any,
    }));
  }
}

export const subagentOrchestrator = new SubagentOrchestrator();
