/**
 * Memory Service
 *
 * Long-term memory management for the agentic chat system.
 * Manages cross-session persistent knowledge that the AI curates itself.
 *
 * Tables:
 *   - forge_ui.memory_entries        (key-value store per workspace)
 *   - forge_ui.workspace_resource_bindings (resource bindings for context injection)
 *   - forge_ui.db_providers          (database provider metadata)
 *   - forge_ui.memory_bank           (legacy table, migrated on demand)
 */

import { query, queryOne } from "@/lib/db";
import crypto from "node:crypto";
import type {
  MemoryEntry,
  MemoryCategory,
  MemorySource,
  UpsertMemoryInput,
} from "@/types";

// ── Constants ──

const MEMORY_CATEGORIES: MemoryCategory[] = [
  "architecture",
  "decisions",
  "instructions",
  "constraints",
  "preferences",
  "general",
];

const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  architecture: "Architecture",
  decisions: "Decisions",
  instructions: "Instructions",
  constraints: "Constraints",
  preferences: "Preferences",
  general: "General",
};

// ── Service ──

export class MemoryService {
  // ────────── CRUD ──────────

  /**
   * Upsert a memory entry by (workspace_id, key).
   * If the key already exists, the value, category, source, confidence,
   * and expires_at are updated and updated_at is refreshed.
   */
  async upsert(
    workspaceId: string,
    input: UpsertMemoryInput,
    userId?: string,
  ): Promise<MemoryEntry> {
    const {
      key,
      value,
      category = "general",
      source = "user",
      confidence = 1.0,
      expires_at,
    } = input;

    const entry = await queryOne<MemoryEntry>(
      `INSERT INTO forge_ui.memory_entries
         (workspace_id, key, value, category, source, confidence, expires_at, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (workspace_id, key) DO UPDATE SET
         value      = EXCLUDED.value,
         category   = EXCLUDED.category,
         source     = EXCLUDED.source,
         confidence = EXCLUDED.confidence,
         expires_at = EXCLUDED.expires_at,
         updated_at = NOW()
       RETURNING *`,
      [
        workspaceId,
        key,
        value,
        category,
        source,
        confidence,
        expires_at ?? null,
        userId ?? null,
      ],
    );

    if (!entry) {
      throw new Error("[memory-service] Failed to upsert memory entry");
    }

    return entry;
  }

  /**
   * Retrieve a single active entry by (workspace_id, key).
   * Returns null if not found or deactivated.
   */
  async get(workspaceId: string, key: string): Promise<MemoryEntry | null> {
    return queryOne<MemoryEntry>(
      "SELECT * FROM forge_ui.memory_entries WHERE workspace_id = $1 AND key = $2",
      [workspaceId, key],
    );
  }

  /**
   * List memory entries for a workspace.
   *
   * @param workspaceId - Target workspace
   * @param category    - Optional category filter
   * @param activeOnly  - Default true; set to false to include soft-deleted entries
   */
  async list(
    workspaceId: string,
    category?: MemoryCategory,
    activeOnly: boolean = true,
  ): Promise<MemoryEntry[]> {
    const conditions: string[] = ["workspace_id = $1"];
    const params: unknown[] = [workspaceId];
    let paramIdx = 2;

    if (category) {
      conditions.push(`category = $${paramIdx++}`);
      params.push(category);
    }

    if (activeOnly) {
      conditions.push("is_active = true");
    }

    return query<MemoryEntry>(
      `SELECT * FROM forge_ui.memory_entries
       WHERE ${conditions.join(" AND ")}
       ORDER BY updated_at DESC`,
      params,
    );
  }

  /**
   * Soft-delete: deactivates the entry so it no longer appears in active queries.
   */
  async delete(workspaceId: string, key: string): Promise<void> {
    await query(
      `UPDATE forge_ui.memory_entries
       SET is_active = false, updated_at = NOW()
       WHERE workspace_id = $1 AND key = $2`,
      [workspaceId, key],
    );
  }

  /**
   * Hard-delete: permanently removes the entry from the database.
   */
  async purge(workspaceId: string, key: string): Promise<void> {
    await query(
      "DELETE FROM forge_ui.memory_entries WHERE workspace_id = $1 AND key = $2",
      [workspaceId, key],
    );
  }

  // ────────── Context Building ──────────

  /**
   * Build a structured system-prompt section from all active memory entries.
   * Organised by category; categories with no entries are omitted.
   * Entries with confidence < 1.0 are annotated with their confidence score.
   *
   * Returns an empty string when there are no entries.
   */
  async buildContextPrompt(workspaceId: string): Promise<string> {
    const entries = await this.list(workspaceId);

    if (entries.length === 0) {
      return "";
    }

    // Group by category
    const grouped = new Map<MemoryCategory, MemoryEntry[]>();
    for (const entry of entries) {
      const cat = entry.category;
      if (!grouped.has(cat)) {
        grouped.set(cat, []);
      }
      grouped.get(cat)!.push(entry);
    }

    const parts: string[] = ["## Project Memory"];

    for (const cat of MEMORY_CATEGORIES) {
      const catEntries = grouped.get(cat);
      if (!catEntries || catEntries.length === 0) continue;

      const label = CATEGORY_LABELS[cat];
      const lines = catEntries.map((e) => {
        const confidenceNote =
          e.confidence < 1.0 ? ` *(confidence: ${e.confidence})*` : "";
        return `- ${e.key}: ${e.value}${confidenceNote}`;
      });

      parts.push(`### ${label}\n${lines.join("\n")}`);
    }

    return parts.join("\n\n");
  }

  // ────────── AI Self-Update ──────────

  /**
   * Batch upsert entries generated by the AI.
   * All entries are marked with source = 'ai' and confidence = 0.8
   * to distinguish AI-curated memory from user-provided facts.
   */
  async updateFromAI(
    workspaceId: string,
    entries: Array<{
      key: string;
      value: string;
      category?: MemoryCategory;
    }>,
  ): Promise<MemoryEntry[]> {
    const results: MemoryEntry[] = [];

    for (const e of entries) {
      const entry = await this.upsert(workspaceId, {
        key: e.key,
        value: e.value,
        category: e.category ?? "general",
        source: "ai",
        confidence: 0.8,
      });
      results.push(entry);
    }

    return results;
  }

  // ────────── Resource Context Injection ──────────

  /**
   * Build a context section describing the resources available to the workspace.
   *
   * - Database bindings are enriched with provider metadata from `forge_ui.db_providers`.
   * - If no custom `context_prompt` is set on a database binding, a default
   *   instruction is injected that tells the AI to use this database for all
   *   persistent storage.
   * - Other resource types use either their custom context_prompt or a brief
   *   generic fallback.
   *
   * Returns an empty string when there are no active bindings.
   */
  async buildResourceContext(workspaceId: string): Promise<string> {
    interface BindingRow {
      id: string;
      resource_type: string;
      resource_id: string;
      role: string;
      context_prompt: string | null;
      config: Record<string, unknown>;
      provider_name: string | null;
      provider_type: string | null;
    }

    const bindings = await query<BindingRow>(
      `SELECT
         wrb.id,
         wrb.resource_type,
         wrb.resource_id,
         wrb.role,
         wrb.context_prompt,
         wrb.config,
         dbp.name          AS provider_name,
         dbp.provider_type AS provider_type
       FROM forge_ui.workspace_resource_bindings wrb
       LEFT JOIN forge_ui.db_providers dbp
         ON wrb.resource_type = 'database' AND wrb.resource_id = dbp.id
       WHERE wrb.workspace_id = $1 AND wrb.is_active = true
       ORDER BY wrb.resource_type, wrb.role`,
      [workspaceId],
    );

    if (bindings.length === 0) {
      return "";
    }

    const parts: string[] = ["## Available Resources"];

    for (const binding of bindings) {
      let label: string;
      let instructions: string;

      if (binding.resource_type === "database") {
        // Database binding — enrich with provider metadata
        const providerLabel = binding.provider_name
          ? ` (${binding.provider_type ?? "PostgreSQL"})`
          : "";
        label = `Database${providerLabel}`;

        instructions =
          binding.context_prompt ??
          "Use this database for ALL persistent storage needs. Do NOT attempt to use SQLite, file-based storage, or any other storage mechanism. Connection details are available via the run_command tool.";
      } else {
        // Generic resource binding
        label = binding.resource_type;
        instructions =
          binding.context_prompt ??
          `This ${binding.resource_type} resource is available for use.`;
      }

      const lines: string[] = [`### ${label}`];
      if (binding.role) {
        lines.push(`- Role: ${binding.role}`);
      }
      lines.push(`- Instructions: ${instructions}`);

      parts.push(lines.join("\n"));
    }

    return parts.join("\n\n");
  }

  // ────────── Migration from Legacy memory_bank ──────────

  /**
   * Migrate all entries from the legacy `forge_ui.memory_bank` table for the
   * given workspace into `forge_ui.memory_entries`.
   *
   * Keys are generated deterministically from the content hash so that
   * re-running the migration is idempotent (entries that already exist are
   * silently skipped).
   *
   * @returns The number of entries successfully migrated.
   */
  async migrateLegacyBank(workspaceId: string): Promise<number> {
    interface LegacyEntry {
      id: string;
      content: string;
      category: string;
      source: string | null;
      created_at: string;
      updated_at: string;
    }

    const legacyEntries = await query<LegacyEntry>(
      "SELECT * FROM forge_ui.memory_bank WHERE workspace_id = $1 ORDER BY created_at ASC",
      [workspaceId],
    );

    if (legacyEntries.length === 0) {
      return 0;
    }

    let migrated = 0;

    for (const legacy of legacyEntries) {
      // Normalise category to known values
      const category: MemoryCategory = MEMORY_CATEGORIES.includes(
        legacy.category as MemoryCategory,
      )
        ? (legacy.category as MemoryCategory)
        : "general";

      // Deterministic key from content hash — makes migration idempotent
      const hash = crypto
        .createHash("sha256")
        .update(legacy.content)
        .digest("hex")
        .substring(0, 12);
      const key = `${category}_${hash}`;

      // Normalise source
      const validSources: MemorySource[] = [
        "user",
        "ai",
        "system",
        "import",
      ];
      const source: MemorySource = validSources.includes(
        legacy.source as MemorySource,
      )
        ? (legacy.source as MemorySource)
        : "user";

      try {
        await query(
          `INSERT INTO forge_ui.memory_entries
             (workspace_id, key, value, category, source, confidence, is_active, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, 1.0, true, $6, $7)
           ON CONFLICT (workspace_id, key) DO NOTHING`,
          [
            workspaceId,
            key,
            legacy.content,
            category,
            source,
            legacy.created_at,
            legacy.updated_at,
          ],
        );
        migrated++;
      } catch (err) {
        console.error(
          "[memory-service] Failed to migrate legacy entry:",
          err,
        );
      }
    }

    return migrated;
  }

  // ────────── Cleanup ──────────

  /**
   * Deactivate entries whose expiry has passed.
   *
   * @param workspaceId - Optional scope; when omitted, expired entries across
   *                      all workspaces are cleaned.
   * @returns The number of entries deactivated.
   */
  async cleanExpired(workspaceId?: string): Promise<number> {
    const conditions: string[] = [
      "expires_at < NOW()",
      "is_active = true",
    ];
    const params: unknown[] = [];
    let paramIdx = 1;

    if (workspaceId) {
      conditions.push(`workspace_id = $${paramIdx++}`);
      params.push(workspaceId);
    }

    const result = await query<{ id: string }>(
      `UPDATE forge_ui.memory_entries
       SET is_active = false, updated_at = NOW()
       WHERE ${conditions.join(" AND ")}
       RETURNING id`,
      params,
    );

    return result.length;
  }
}

// ── Singleton ──

export const memoryService = new MemoryService();
