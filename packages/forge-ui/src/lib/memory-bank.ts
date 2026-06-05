/**
 * Memory Bank Service
 *
 * Persistent knowledge store for workspace-level architectural decisions,
 * instructions, and context that should be automatically included in AI sessions.
 */

import { query, queryOne } from "@/lib/db";

export interface MemoryBankEntry {
  id: string;
  workspace_id: string;
  title: string;
  content: string;
  category: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type MemoryBankCategory =
  | "architecture"
  | "decisions"
  | "instructions"
  | "constraints"
  | "general";

export const MEMORY_BANK_CATEGORIES: { value: MemoryBankCategory; label: string }[] = [
  { value: "architecture", label: "Architecture" },
  { value: "decisions", label: "Decisions" },
  { value: "instructions", label: "Instructions" },
  { value: "constraints", label: "Constraints" },
  { value: "general", label: "General" },
];

/**
 * Create a new memory bank entry.
 */
export async function createMemoryEntry(params: {
  workspaceId: string;
  title: string;
  content: string;
  category?: MemoryBankCategory;
  userId?: string;
}): Promise<MemoryBankEntry> {
  const { workspaceId, title, content, category = "general", userId } = params;

  const entry = await queryOne<MemoryBankEntry>(
    `INSERT INTO forge_ui.memory_bank (workspace_id, title, content, category, created_by)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [workspaceId, title, content, category, userId ?? null],
  );

  if (!entry) {
    throw new Error("Failed to create memory bank entry");
  }

  return entry;
}

/**
 * List memory bank entries for a workspace, optionally filtered by category.
 */
export async function listMemoryEntries(
  workspaceId: string,
  category?: string,
): Promise<MemoryBankEntry[]> {
  if (category) {
    return query<MemoryBankEntry>(
      `SELECT * FROM forge_ui.memory_bank
       WHERE workspace_id = $1 AND category = $2
       ORDER BY updated_at DESC`,
      [workspaceId, category],
    );
  }

  return query<MemoryBankEntry>(
    `SELECT * FROM forge_ui.memory_bank
     WHERE workspace_id = $1
     ORDER BY category, updated_at DESC`,
    [workspaceId],
  );
}

/**
 * Get a single memory bank entry.
 */
export async function getMemoryEntry(
  entryId: string,
): Promise<MemoryBankEntry | null> {
  return queryOne<MemoryBankEntry>(
    "SELECT * FROM forge_ui.memory_bank WHERE id = $1",
    [entryId],
  );
}

/**
 * Update a memory bank entry.
 */
export async function updateMemoryEntry(
  entryId: string,
  updates: {
    title?: string;
    content?: string;
    category?: string;
  },
): Promise<MemoryBankEntry | null> {
  const sets: string[] = [];
  const values: unknown[] = [];
  let paramIndex = 1;

  if (updates.title !== undefined) {
    sets.push(`title = $${paramIndex++}`);
    values.push(updates.title);
  }

  if (updates.content !== undefined) {
    sets.push(`content = $${paramIndex++}`);
    values.push(updates.content);
  }

  if (updates.category !== undefined) {
    sets.push(`category = $${paramIndex++}`);
    values.push(updates.category);
  }

  if (sets.length === 0) return getMemoryEntry(entryId);

  sets.push("updated_at = NOW()");
  values.push(entryId);

  return queryOne<MemoryBankEntry>(
    `UPDATE forge_ui.memory_bank SET ${sets.join(", ")} WHERE id = $${values.length} RETURNING *`,
    values,
  );
}

/**
 * Delete a memory bank entry.
 */
export async function deleteMemoryEntry(entryId: string): Promise<boolean> {
  const result = await query(
    "DELETE FROM forge_ui.memory_bank WHERE id = $1",
    [entryId],
  );
  return result.length > 0;
}

/**
 * Build the memory bank context string for inclusion in AI system prompts.
 * Returns formatted text of all memory bank entries for the workspace.
 */
export async function buildMemoryBankContext(
  workspaceId: string,
): Promise<string> {
  const entries = await listMemoryEntries(workspaceId);

  if (entries.length === 0) {
    return "";
  }

  const sections = entries.map((entry) => {
    return `### ${entry.title} [${entry.category}]\n${entry.content}`;
  });

  return `## Memory Bank\n\nThe following are architectural decisions, instructions, and constraints for this workspace:\n\n${sections.join("\n\n")}`;
}
