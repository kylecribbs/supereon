/**
 * Scrum Service
 *
 * Manages epics, stories, and tasks for the scrum board.
 * Replaces the particles-service.ts for the new scrum model.
 * Provides CRUD operations, reordering, dependency management,
 * board summaries, and next-task selection.
 */

import { query, queryOne, transaction } from "@/lib/db";
import type {
  ScrumStatus,
  Epic,
  Story,
  Task,
  TaskDependency,
  CreateEpicInput,
  UpdateEpicInput,
  CreateStoryInput,
  UpdateStoryInput,
  CreateTaskInput,
  UpdateTaskInput,
  BoardSummary,
} from "@/types";

class ScrumService {
  // ── Epics ──

  /**
   * Create a new epic. Auto-computes sort_order if not provided.
   */
  async createEpic(
    workspaceId: string,
    input: CreateEpicInput,
    userId?: string,
    sessionId?: string,
  ): Promise<Epic> {
    let sortOrder = input.sort_order;
    if (sortOrder === undefined || sortOrder === null) {
      const maxRow = await queryOne<{ max_sort: number | null }>(
        "SELECT MAX(sort_order) as max_sort FROM forge_ui.epics WHERE workspace_id = $1",
        [workspaceId],
      );
      sortOrder = (maxRow?.max_sort ?? -1) + 1;
    }

    const epic = await queryOne<Epic>(
      `INSERT INTO forge_ui.epics
         (workspace_id, title, description, status, priority, sort_order, created_by, session_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7::uuid, $8::uuid)
       RETURNING *`,
      [
        workspaceId,
        input.title,
        input.description ?? null,
        input.status ?? "backlog",
        input.priority ?? 0,
        sortOrder,
        userId ?? null,
        sessionId ?? null,
      ],
    );
    if (!epic) throw new Error("Failed to create epic");
    return epic;
  }

  /**
   * Get a single epic by ID.
   */
  async getEpic(epicId: string): Promise<Epic | null> {
    return queryOne<Epic>(
      "SELECT * FROM forge_ui.epics WHERE id = $1",
      [epicId],
    );
  }

  /**
   * List epics for a workspace, ordered by sort_order.
   * Optionally filtered by status.
   */
  async listEpics(
    workspaceId: string,
    status?: ScrumStatus,
  ): Promise<Epic[]> {
    if (status) {
      return query<Epic>(
        "SELECT * FROM forge_ui.epics WHERE workspace_id = $1 AND status = $2 ORDER BY sort_order ASC",
        [workspaceId, status],
      );
    }
    return query<Epic>(
      "SELECT * FROM forge_ui.epics WHERE workspace_id = $1 ORDER BY sort_order ASC",
      [workspaceId],
    );
  }

  /**
   * Update an epic with dynamic fields from UpdateEpicInput.
   */
  async updateEpic(
    epicId: string,
    input: UpdateEpicInput,
  ): Promise<Epic | null> {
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
    }
    if (input.priority !== undefined) {
      sets.push(`priority = $${values.length + 1}`);
      values.push(input.priority);
    }
    if (input.sort_order !== undefined) {
      sets.push(`sort_order = $${values.length + 1}`);
      values.push(input.sort_order);
    }

    if (sets.length === 0) {
      return this.getEpic(epicId);
    }

    sets.push("updated_at = NOW()");
    values.push(epicId);

    return queryOne<Epic>(
      `UPDATE forge_ui.epics SET ${sets.join(", ")} WHERE id = $${values.length} RETURNING *`,
      values,
    );
  }

  /**
   * Delete an epic and all its stories/tasks (cascading).
   */
  async deleteEpic(epicId: string): Promise<void> {
    await query("DELETE FROM forge_ui.epics WHERE id = $1", [epicId]);
  }

  /**
   * Batch update sort_order for epics in a workspace.
   * The array of epicIds defines the new order (0-based index becomes sort_order).
   */
  async reorderEpics(
    workspaceId: string,
    epicIds: string[],
  ): Promise<void> {
    if (epicIds.length === 0) return;

    await transaction(async (client) => {
      for (let i = 0; i < epicIds.length; i++) {
        await client.query(
          "UPDATE forge_ui.epics SET sort_order = $1, updated_at = NOW() WHERE id = $2 AND workspace_id = $3",
          [i, epicIds[i], workspaceId],
        );
      }
    });
  }

  // ── Stories ──

  /**
   * Create a new story under an epic. Auto-computes sort_order if not provided.
   */
  async createStory(
    epicId: string,
    workspaceId: string,
    input: CreateStoryInput,
    userId?: string,
    sessionId?: string,
  ): Promise<Story> {
    let sortOrder = input.sort_order;
    if (sortOrder === undefined || sortOrder === null) {
      const maxRow = await queryOne<{ max_sort: number | null }>(
        "SELECT MAX(sort_order) as max_sort FROM forge_ui.stories WHERE epic_id = $1",
        [epicId],
      );
      sortOrder = (maxRow?.max_sort ?? -1) + 1;
    }

    const story = await queryOne<Story>(
      `INSERT INTO forge_ui.stories
         (epic_id, workspace_id, title, description, status, priority, sort_order, agent_slug, created_by, session_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::uuid, $10::uuid)
       RETURNING *`,
      [
        epicId,
        workspaceId,
        input.title,
        input.description ?? null,
        input.status ?? "backlog",
        input.priority ?? 0,
        sortOrder,
        input.agent_slug ?? null,
        userId ?? null,
        sessionId ?? null,
      ],
    );
    if (!story) throw new Error("Failed to create story");
    return story;
  }

  /**
   * Get a single story by ID.
   */
  async getStory(storyId: string): Promise<Story | null> {
    return queryOne<Story>(
      "SELECT * FROM forge_ui.stories WHERE id = $1",
      [storyId],
    );
  }

  /**
   * List stories for an epic, ordered by sort_order.
   */
  async listStories(epicId: string): Promise<Story[]> {
    return query<Story>(
      "SELECT * FROM forge_ui.stories WHERE epic_id = $1 ORDER BY sort_order ASC",
      [epicId],
    );
  }

  /**
   * List all stories for a workspace, optionally filtered by status.
   */
  async listStoriesByWorkspace(
    workspaceId: string,
    status?: ScrumStatus,
  ): Promise<Story[]> {
    if (status) {
      return query<Story>(
        "SELECT * FROM forge_ui.stories WHERE workspace_id = $1 AND status = $2 ORDER BY sort_order ASC",
        [workspaceId, status],
      );
    }
    return query<Story>(
      "SELECT * FROM forge_ui.stories WHERE workspace_id = $1 ORDER BY sort_order ASC",
      [workspaceId],
    );
  }

  /**
   * Update a story with dynamic fields from UpdateStoryInput.
   */
  async updateStory(
    storyId: string,
    input: UpdateStoryInput,
  ): Promise<Story | null> {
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
    }
    if (input.priority !== undefined) {
      sets.push(`priority = $${values.length + 1}`);
      values.push(input.priority);
    }
    if (input.sort_order !== undefined) {
      sets.push(`sort_order = $${values.length + 1}`);
      values.push(input.sort_order);
    }
    if (input.agent_slug !== undefined) {
      sets.push(`agent_slug = $${values.length + 1}`);
      values.push(input.agent_slug);
    }

    if (sets.length === 0) {
      return this.getStory(storyId);
    }

    sets.push("updated_at = NOW()");
    values.push(storyId);

    return queryOne<Story>(
      `UPDATE forge_ui.stories SET ${sets.join(", ")} WHERE id = $${values.length} RETURNING *`,
      values,
    );
  }

  /**
   * Delete a story and all its tasks (cascading).
   */
  async deleteStory(storyId: string): Promise<void> {
    await query("DELETE FROM forge_ui.stories WHERE id = $1", [storyId]);
  }

  /**
   * Batch update sort_order for stories within an epic.
   */
  async reorderStories(
    epicId: string,
    storyIds: string[],
  ): Promise<void> {
    if (storyIds.length === 0) return;

    await transaction(async (client) => {
      for (let i = 0; i < storyIds.length; i++) {
        await client.query(
          "UPDATE forge_ui.stories SET sort_order = $1, updated_at = NOW() WHERE id = $2 AND epic_id = $3",
          [i, storyIds[i], epicId],
        );
      }
    });
  }

  // ── Tasks ──

  /**
   * Create a new task under a story. Auto-computes sort_order if not provided.
   */
  async createTask(
    storyId: string,
    epicId: string,
    workspaceId: string,
    input: CreateTaskInput,
    userId?: string,
    sessionId?: string,
  ): Promise<Task> {
    let sortOrder = input.sort_order;
    if (sortOrder === undefined || sortOrder === null) {
      const maxRow = await queryOne<{ max_sort: number | null }>(
        "SELECT MAX(sort_order) as max_sort FROM forge_ui.tasks WHERE story_id = $1",
        [storyId],
      );
      sortOrder = (maxRow?.max_sort ?? -1) + 1;
    }

    const task = await queryOne<Task>(
      `INSERT INTO forge_ui.tasks
         (story_id, epic_id, workspace_id, title, description, status, priority, sort_order, agent_slug, created_by, session_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::uuid, $11::uuid)
       RETURNING *`,
      [
        storyId,
        epicId,
        workspaceId,
        input.title,
        input.description ?? null,
        input.status ?? "backlog",
        input.priority ?? 0,
        sortOrder,
        input.agent_slug ?? null,
        userId ?? null,
        sessionId ?? null,
      ],
    );
    if (!task) throw new Error("Failed to create task");
    return task;
  }

  /**
   * Get a single task by ID.
   */
  async getTask(taskId: string): Promise<Task | null> {
    return queryOne<Task>(
      "SELECT * FROM forge_ui.tasks WHERE id = $1",
      [taskId],
    );
  }

  /**
   * List tasks for a story, ordered by sort_order.
   */
  async listTasks(storyId: string): Promise<Task[]> {
    return query<Task>(
      "SELECT * FROM forge_ui.tasks WHERE story_id = $1 ORDER BY sort_order ASC",
      [storyId],
    );
  }

  /**
   * List all tasks for a workspace, optionally filtered by status.
   */
  async listTasksByWorkspace(
    workspaceId: string,
    status?: ScrumStatus,
  ): Promise<Task[]> {
    if (status) {
      return query<Task>(
        "SELECT * FROM forge_ui.tasks WHERE workspace_id = $1 AND status = $2 ORDER BY sort_order ASC",
        [workspaceId, status],
      );
    }
    return query<Task>(
      "SELECT * FROM forge_ui.tasks WHERE workspace_id = $1 ORDER BY sort_order ASC",
      [workspaceId],
    );
  }

  /**
   * List all tasks for an epic, optionally filtered by status.
   */
  async listTasksByEpic(
    epicId: string,
    status?: ScrumStatus,
  ): Promise<Task[]> {
    if (status) {
      return query<Task>(
        "SELECT * FROM forge_ui.tasks WHERE epic_id = $1 AND status = $2 ORDER BY sort_order ASC",
        [epicId, status],
      );
    }
    return query<Task>(
      "SELECT * FROM forge_ui.tasks WHERE epic_id = $1 ORDER BY sort_order ASC",
      [epicId],
    );
  }

  /**
   * Update a task with dynamic fields from UpdateTaskInput.
   *
   * Auto-sets started_at when transitioning to 'in_progress'
   * and completed_at when transitioning to 'done'.
   */
  async updateTask(
    taskId: string,
    input: UpdateTaskInput,
  ): Promise<Task | null> {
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

      if (input.status === "in_progress") {
        sets.push("started_at = COALESCE(started_at, NOW())");
      } else if (input.status === "done") {
        sets.push("completed_at = COALESCE(completed_at, NOW())");
      }
    }
    if (input.priority !== undefined) {
      sets.push(`priority = $${values.length + 1}`);
      values.push(input.priority);
    }
    if (input.sort_order !== undefined) {
      sets.push(`sort_order = $${values.length + 1}`);
      values.push(input.sort_order);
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
    if (input.output !== undefined) {
      sets.push(`output = $${values.length + 1}`);
      values.push(input.output);
    }

    if (sets.length === 0) {
      return this.getTask(taskId);
    }

    sets.push("updated_at = NOW()");
    values.push(taskId);

    return queryOne<Task>(
      `UPDATE forge_ui.tasks SET ${sets.join(", ")} WHERE id = $${values.length} RETURNING *`,
      values,
    );
  }

  /**
   * Delete a task.
   */
  async deleteTask(taskId: string): Promise<void> {
    await query("DELETE FROM forge_ui.tasks WHERE id = $1", [taskId]);
  }

  /**
   * Batch update sort_order for tasks within a story.
   */
  async reorderTasks(
    storyId: string,
    taskIds: string[],
  ): Promise<void> {
    if (taskIds.length === 0) return;

    await transaction(async (client) => {
      for (let i = 0; i < taskIds.length; i++) {
        await client.query(
          "UPDATE forge_ui.tasks SET sort_order = $1, updated_at = NOW() WHERE id = $2 AND story_id = $3",
          [i, taskIds[i], storyId],
        );
      }
    });
  }

  /**
   * Convenience method: marks a task as ready for testing.
   * Sets status to 'test', along with result metadata and completed_at.
   */
  async completeTask(
    taskId: string,
    resultSummary: string,
    fileChanges?: Array<{ path: string; action: string }>,
    output?: string,
  ): Promise<Task | null> {
    return queryOne<Task>(
      `UPDATE forge_ui.tasks
       SET status = 'test',
           result_summary = $1,
           file_changes = $2::jsonb,
           output = $3,
           started_at = COALESCE(started_at, NOW()),
           completed_at = COALESCE(completed_at, NOW()),
           updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [
        resultSummary,
        JSON.stringify(fileChanges ?? []),
        output ?? null,
        taskId,
      ],
    );
  }

  // ── Dependencies ──

  /**
   * Add a dependency: taskId depends on dependsOnTaskId.
   */
  async addDependency(
    taskId: string,
    dependsOnTaskId: string,
  ): Promise<TaskDependency> {
    const dep = await queryOne<TaskDependency>(
      `INSERT INTO forge_ui.task_dependencies (task_id, depends_on_task_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING
       RETURNING *`,
      [taskId, dependsOnTaskId],
    );
    if (!dep) throw new Error("Failed to add dependency");
    return dep;
  }

  /**
   * Remove a dependency.
   */
  async removeDependency(
    taskId: string,
    dependsOnTaskId: string,
  ): Promise<void> {
    await query(
      "DELETE FROM forge_ui.task_dependencies WHERE task_id = $1 AND depends_on_task_id = $2",
      [taskId, dependsOnTaskId],
    );
  }

  /**
   * List all dependencies for a task.
   */
  async getDependencies(taskId: string): Promise<TaskDependency[]> {
    return query<TaskDependency>(
      "SELECT * FROM forge_ui.task_dependencies WHERE task_id = $1",
      [taskId],
    );
  }

  /**
   * Find tasks in a workspace whose dependencies are not all 'done'.
   * These tasks are blocked and cannot proceed.
   */
  async getBlockedTasks(workspaceId: string): Promise<Task[]> {
    return query<Task>(
      `SELECT t.* FROM forge_ui.tasks t
       WHERE t.workspace_id = $1
         AND t.status != 'done'
         AND EXISTS (
           SELECT 1 FROM forge_ui.task_dependencies td
           JOIN forge_ui.tasks dt ON dt.id = td.depends_on_task_id
           WHERE td.task_id = t.id AND dt.status != 'done'
         )
       ORDER BY t.sort_order ASC`,
      [workspaceId],
    );
  }

  // ── Board Summary ──

  /**
   * Get a comprehensive board summary for a workspace.
   * Returns counts by status for epics, stories, and tasks,
   * plus epics with their stories and tasks loaded.
   */
  async getBoardSummary(workspaceId: string): Promise<BoardSummary> {
    const [epicCounts, storyCounts, taskCounts, epics] = await Promise.all([
      query<{ status: string; count: number }>(
        `SELECT status, COUNT(*)::int as count
         FROM forge_ui.epics
         WHERE workspace_id = $1
         GROUP BY status`,
        [workspaceId],
      ),
      query<{ status: string; count: number }>(
        `SELECT status, COUNT(*)::int as count
         FROM forge_ui.stories
         WHERE workspace_id = $1
         GROUP BY status`,
        [workspaceId],
      ),
      query<{ status: string; count: number }>(
        `SELECT status, COUNT(*)::int as count
         FROM forge_ui.tasks
         WHERE workspace_id = $1
         GROUP BY status`,
        [workspaceId],
      ),
      this.listEpics(workspaceId),
    ]);

    // Build byStatus maps for each level
    const epicByStatus: Record<string, number> = {};
    let epicTotal = 0;
    for (const row of epicCounts) {
      epicByStatus[row.status] = row.count;
      epicTotal += row.count;
    }

    const storyByStatus: Record<string, number> = {};
    let storyTotal = 0;
    for (const row of storyCounts) {
      storyByStatus[row.status] = row.count;
      storyTotal += row.count;
    }

    const taskByStatus: Record<string, number> = {};
    let taskTotal = 0;
    for (const row of taskCounts) {
      taskByStatus[row.status] = row.count;
      taskTotal += row.count;
    }

    // Load stories with tasks for each epic
    const epicsWithStories: Epic[] = [];
    for (const epic of epics) {
      const stories = await this.listStories(epic.id);
      const storiesWithTasks: Story[] = [];
      for (const story of stories) {
        const tasks = await this.listTasks(story.id);
        storiesWithTasks.push({ ...story, tasks });
      }
      epicsWithStories.push({ ...epic, stories: storiesWithTasks });
    }

    return {
      epics: epicsWithStories as BoardSummary["epics"],
      counts: {
        epics: epicByStatus as Record<ScrumStatus, number>,
        stories: storyByStatus as Record<ScrumStatus, number>,
        tasks: taskByStatus as Record<ScrumStatus, number>,
      },
    };
  }

  // ── Next Task (for /continue) ──

  /**
   * Find the highest priority task with status 'to_do' that is not blocked
   * by incomplete dependencies. Prioritizes tasks with no dependencies first,
   * then those whose dependencies are all done.
   *
   * Returns null if no unblocked, ready task exists.
   */
  async getNextTask(workspaceId: string): Promise<Task | null> {
    return queryOne<Task>(
      `SELECT t.* FROM forge_ui.tasks t
       WHERE t.workspace_id = $1
         AND t.status = 'to_do'
         AND (
           NOT EXISTS (
             SELECT 1 FROM forge_ui.task_dependencies td
             WHERE td.task_id = t.id
           )
           OR NOT EXISTS (
             SELECT 1 FROM forge_ui.task_dependencies td
             JOIN forge_ui.tasks dt ON dt.id = td.depends_on_task_id
             WHERE td.task_id = t.id AND dt.status != 'done'
           )
         )
       ORDER BY t.sort_order ASC, t.priority DESC NULLS LAST
       LIMIT 1`,
      [workspaceId],
    );
  }
}

export const scrumService = new ScrumService();
