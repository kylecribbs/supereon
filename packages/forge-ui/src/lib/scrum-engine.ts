/**
 * Scrum Engine
 *
 * Handles slash command execution for the scrum board by calling the scrum
 * service and yielding SSE events for the chat stream. Each command type is
 * dispatched to its own handler method for clarity.
 *
 * The `/plan` command is a placeholder — the actual AI-driven generation of
 * epics/stories/tasks happens in the ai-engine loop via tool calls. All other
 * commands perform immediate scrum service operations and emit `task_status`
 * or `scrum_update` events.
 */

import { scrumService } from "@/lib/scrum-service";
import { contextManager } from "@/lib/context-manager";
import type { OrchestratorEvent, Task, ScrumStatus } from "@/types";
import type { SlashCommand } from "@/lib/slash-commands";

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

export interface ScrumEngineContext {
  workspaceId: string;
  sessionId: string;
  userId: string;
}

// ---------------------------------------------------------------------------
// ScrumEngine
// ---------------------------------------------------------------------------

export class ScrumEngine {
  private ctx: ScrumEngineContext;

  constructor(ctx: ScrumEngineContext) {
    this.ctx = ctx;
  }

  // ── Public API ───────────────────────────────────────────────────────────

  /**
   * Process a parsed slash command and yield SSE events for the chat stream.
   * Wraps the entire dispatch in a try/catch so every command is guaranteed to
   * yield either a result or an error event.
   */
  async *handleSlashCommand(
    command: SlashCommand,
  ): AsyncGenerator<OrchestratorEvent> {
    try {
      switch (command.type) {
        case "plan":
          yield* this.handlePlan();
          return;
        case "compact":
          yield* this.handleCompact();
          return;
        case "continue":
          yield* this.handleContinue();
          return;
        case "execute":
          yield* this.handleExecute(command.targetType, command.targetId);
          return;
        case "pause":
          yield* this.handlePause();
          return;
        case "approve":
          yield* this.handleApprove(command.taskId);
          return;
        case "reject":
          yield* this.handleReject(command.taskId);
          return;
        case "assign":
          yield* this.handleAssign(command.agent, command.taskId);
          return;
        case "prioritize":
          yield* this.handlePrioritize(command.taskId, command.priority);
          return;
        case "status":
          yield* this.handleStatus();
          return;
        case "unknown":
          yield {
            type: "error",
            data: { message: `Unknown command: ${command.raw}` },
          };
          return;
      }
    } catch (err) {
      yield {
        type: "error",
        data: {
          message: `Command failed: ${err instanceof Error ? err.message : String(err)}`,
        },
      };
    }
  }

  // ── Command Handlers ─────────────────────────────────────────────────────

  /**
   * `/plan` – placeholder that signals the AI to start generating a board.
   * The actual epic/story/task generation is driven by the AI loop in
   * ai-engine.ts via tool calls; this handler simply acknowledges the request.
   */
  private async *handlePlan(): AsyncGenerator<OrchestratorEvent> {
    yield {
      type: "scrum_update",
      data: {
        message:
          "Generating scrum board from prompt... AI will propose epics for your review.",
      },
    };
  }

  /**
   * `/compact` – force compaction of conversation history.
   * Saves context space by summarizing older messages.
   */
  private async *handleCompact(): AsyncGenerator<OrchestratorEvent> {
    const result = await contextManager.forceCompact(this.ctx.sessionId);

    if (!result.success) {
      yield {
        type: "error",
        data: { message: "Compaction failed. The conversation may be too short to compact." },
      };
      return;
    }

    const summary =
      result.messagesCompacted > 0
        ? `Compacted ${result.messagesCompacted} messages (${result.tokensBefore.toLocaleString()} → ${result.tokensAfter.toLocaleString()} tokens). Context freed up.`
        : "Nothing to compact — the conversation is already minimal.";

    yield {
      type: "compaction",
      data: {
        messagesCompacted: result.messagesCompacted,
        tokensBefore: result.tokensBefore,
        tokensAfter: result.tokensAfter,
        message: summary,
      },
    };

    // Also emit as a system message so it shows in the chat
    yield {
      type: "done",
      data: { message: summary, agent: "system" },
    };
  }

  /**
   * `/continue` – picks up the next highest-priority unblocked task (status
   * `to_do`) and moves it to `in_progress`.
   */
  private async *handleContinue(): AsyncGenerator<OrchestratorEvent> {
    const task = await scrumService.getNextTask(this.ctx.workspaceId);

    if (task) {
      const updated = await scrumService.updateTask(task.id, {
        status: "in_progress" as ScrumStatus,
      });
      yield {
        type: "task_status",
        data: {
          ...updated,
          message: `Continuing with: ${task.title}`,
        },
      };
    } else {
      yield {
        type: "done",
        data: {
          message: "No tasks to continue. Use /plan to generate a board.",
        },
      };
    }
  }

  /**
   * `/execute <epic|story> <id>` – finds all child tasks that are in `to_do`
   * or `backlog` and promotes them to `in_progress`.
   */
  private async *handleExecute(
    targetType: "epic" | "story",
    targetId: string,
  ): AsyncGenerator<OrchestratorEvent> {
    const tasks =
      targetType === "epic"
        ? await scrumService.listTasksByEpic(targetId)
        : await scrumService.listTasks(targetId);

    const pendingTasks = tasks.filter(
      (t) => t.status === "to_do" || t.status === "backlog",
    );

    if (pendingTasks.length === 0) {
      yield {
        type: "scrum_update",
        data: {
          message: `No pending (to_do/backlog) tasks found for ${targetType} ${targetId}.`,
        },
      };
      return;
    }

    for (const task of pendingTasks) {
      const updated = await scrumService.updateTask(task.id, {
        status: "in_progress" as ScrumStatus,
      });
      yield {
        type: "task_status",
        data: {
          ...updated,
          message: `Starting: ${task.title}`,
        },
      };
    }
  }

  /**
   * `/pause` – finds all `in_progress` tasks for this workspace and moves them
   * back to `to_do`.
   */
  private async *handlePause(): AsyncGenerator<OrchestratorEvent> {
    const inProgressTasks = await scrumService.listTasksByWorkspace(
      this.ctx.workspaceId,
      "in_progress" as ScrumStatus,
    );

    if (inProgressTasks.length === 0) {
      yield {
        type: "scrum_update",
        data: { message: "No tasks currently in progress to pause." },
      };
      return;
    }

    for (const task of inProgressTasks) {
      const updated = await scrumService.updateTask(task.id, {
        status: "to_do" as ScrumStatus,
      });
      yield {
        type: "task_status",
        data: {
          ...updated,
          message: `Paused: ${task.title}`,
        },
      };
    }
  }

  /**
   * `/approve [taskId]` – moves a task from `human_review` to `done`.
   * If no taskId is given, picks the first `human_review` task.
   */
  private async *handleApprove(
    taskId?: string,
  ): AsyncGenerator<OrchestratorEvent> {
    const task = await this.resolveReviewTask(taskId);
    if (!task) {
      yield {
        type: "scrum_update",
        data: {
          message: taskId
            ? `Task ${taskId} not found.`
            : "No tasks in human review to approve.",
        },
      };
      return;
    }

    const updated = await scrumService.updateTask(task.id, {
      status: "done" as ScrumStatus,
    });
    yield {
      type: "task_status",
      data: {
        ...updated,
        message: `Approved: ${task.title}`,
      },
    };
  }

  /**
   * `/reject [taskId]` – moves a task from `human_review` back to `to_do`.
   * If no taskId is given, picks the first `human_review` task.
   */
  private async *handleReject(
    taskId?: string,
  ): AsyncGenerator<OrchestratorEvent> {
    const task = await this.resolveReviewTask(taskId);
    if (!task) {
      yield {
        type: "scrum_update",
        data: {
          message: taskId
            ? `Task ${taskId} not found.`
            : "No tasks in human review to reject.",
        },
      };
      return;
    }

    const updated = await scrumService.updateTask(task.id, {
      status: "to_do" as ScrumStatus,
    });
    yield {
      type: "task_status",
      data: {
        ...updated,
        message: `Rejected, sent back to To Do: ${task.title}`,
      },
    };
  }

  /**
   * `/assign <agent> <taskId>` – sets `agent_override` on a task so the user
   * can pin a specific agent regardless of auto-suggestion.
   */
  private async *handleAssign(
    agent: string,
    taskId: string,
  ): AsyncGenerator<OrchestratorEvent> {
    const task = await scrumService.getTask(taskId);
    if (!task) {
      yield {
        type: "error",
        data: { message: `Task ${taskId} not found.` },
      };
      return;
    }

    const updated = await scrumService.updateTask(task.id, {
      agent_override: agent,
    });
    yield {
      type: "task_status",
      data: {
        ...updated,
        message: `Assigned ${agent} to: ${task.title}`,
      },
    };
  }

  /**
   * `/prioritize <taskId> <priority>` – updates the numeric priority of a task.
   */
  private async *handlePrioritize(
    taskId: string,
    priority: number,
  ): AsyncGenerator<OrchestratorEvent> {
    const task = await scrumService.getTask(taskId);
    if (!task) {
      yield {
        type: "error",
        data: { message: `Task ${taskId} not found.` },
      };
      return;
    }

    const updated = await scrumService.updateTask(task.id, { priority });
    yield {
      type: "task_status",
      data: {
        ...updated,
        message: `Prioritized "${task.title}" to ${priority}`,
      },
    };
  }

  /**
   * `/status` – fetches the board summary and emits a formatted message with
   * counts for epics, stories, and tasks broken down by status.
   */
  private async *handleStatus(): AsyncGenerator<OrchestratorEvent> {
    const summary = await scrumService.getBoardSummary(this.ctx.workspaceId);

    const lines: string[] = ["📋 Board Summary"];

    const sumRecord = (rec: Record<string, number>): number =>
      Object.values(rec).reduce((a, b) => a + b, 0);

    const formatCounts = (
      label: string,
      counts: Record<string, number>,
    ): string => {
      const total = sumRecord(counts);
      const parts = Object.entries(counts)
        .filter(([, count]) => count > 0)
        .map(([status, count]) => `${status}: ${count}`);
      return `${label}: ${total}${parts.length > 0 ? ` (${parts.join(", ")})` : ""}`;
    };

    lines.push(formatCounts("Epics", summary.counts.epics as Record<string, number>));
    lines.push(formatCounts("Stories", summary.counts.stories as Record<string, number>));
    lines.push(formatCounts("Tasks", summary.counts.tasks as Record<string, number>));

    lines.push(`\n${summary.epics.length} epic(s) on the board.`);

    yield {
      type: "scrum_update",
      data: { message: lines.join("\n") },
    };
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  /**
   * Resolve a task that may be in `human_review`. If an explicit `taskId` is
   * provided, fetch that task directly. Otherwise find the first task in
   * `human_review` status for the current workspace.
   *
   * Returns `null` when no matching task is found.
   */
  private async resolveReviewTask(
    taskId?: string,
  ): Promise<Task | null> {
    if (taskId) {
      return scrumService.getTask(taskId);
    }

    const reviewTasks = await scrumService.listTasksByWorkspace(
      this.ctx.workspaceId,
      "human_review" as ScrumStatus,
    );
    return reviewTasks[0] ?? null;
  }

  // ── Static helpers ───────────────────────────────────────────────────────

  /**
   * Auto-suggest an agent based on keywords in the task title/description.
   *
   * Heuristic (first match wins):
   *  - implement, build, create, code, develop  → "developer"
   *  - review, audit, check                     → "reviewer"
   *  - debug, fix, error, bug                   → "debugger"
   *  - plan, design, architect                  → "planner"
   *  - research, analyze, investigate           → "ask" (read-only)
   *  - default                                  → "developer"
   */
  static suggestAgent(taskTitle: string, taskDescription?: string): string {
    const text = `${taskTitle} ${taskDescription ?? ""}`.toLowerCase();

    if (/implement|build|create|code|develop/.test(text)) {
      return "developer";
    }
    if (/review|audit|check/.test(text)) {
      return "reviewer";
    }
    if (/debug|fix|error|bug/.test(text)) {
      return "debugger";
    }
    if (/plan|design|architect/.test(text)) {
      return "planner";
    }
    if (/research|analyze|investigate/.test(text)) {
      return "ask";
    }

    return "developer";
  }
}
