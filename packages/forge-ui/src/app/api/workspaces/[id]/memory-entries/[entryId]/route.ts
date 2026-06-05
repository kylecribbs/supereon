import { NextRequest, NextResponse } from "next/server";
import { memoryService } from "@/lib/memory-service";
import type { MemoryCategory, MemoryEntry } from "@/types";

/**
 * Helper to look up a memory entry by its primary key (id).
 * Returns null if not found.
 */
async function getEntryById(
  workspaceId: string,
  entryId: string,
): Promise<MemoryEntry | null> {
  // The memory-service does not expose a get-by-id, so we reach into the DB
  // directly via the existing query pattern. We rely on the fact that
  // memory_entries.id is unique per row.
  const { queryOne } = await import("@/lib/db");
  return queryOne<MemoryEntry>(
    `SELECT * FROM forge_ui.memory_entries
     WHERE id = $1 AND workspace_id = $2`,
    [entryId, workspaceId],
  );
}

/**
 * PATCH /api/workspaces/[id]/memory-entries/[entryId]
 *
 * Update a specific memory entry. Fetches the existing entry by id, then
 * upserts by key with the provided partial fields.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; entryId: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: workspaceId, entryId } = await params;

  try {
    const existing = await getEntryById(workspaceId, entryId);
    if (!existing) {
      return NextResponse.json(
        { error: "Memory entry not found" },
        { status: 404 },
      );
    }

    const body = (await request.json()) as {
      value?: string;
      category?: MemoryCategory;
      confidence?: number;
      expires_at?: string;
    };

    // Merge the incoming fields with the existing values so the upsert is a true update
    const updated = await memoryService.upsert(
      workspaceId,
      {
        key: existing.key,
        value: body.value ?? existing.value,
        category: body.category ?? existing.category,
        confidence: body.confidence ?? existing.confidence,
        expires_at: body.expires_at !== undefined ? body.expires_at : existing.expires_at ?? undefined,
      },
      userId,
    );

    return NextResponse.json(updated);
  } catch (error) {
    console.error("[memory-entries] Failed to update entry:", error);
    return NextResponse.json(
      { error: "Failed to update memory entry" },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/workspaces/[id]/memory-entries/[entryId]
 *
 * Hard-delete (purge) a memory entry by id. Fetches the entry first to
 * obtain the key, then permanently removes it from the database.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; entryId: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: workspaceId, entryId } = await params;

  try {
    const existing = await getEntryById(workspaceId, entryId);
    if (!existing) {
      return NextResponse.json(
        { error: "Memory entry not found" },
        { status: 404 },
      );
    }

    await memoryService.purge(workspaceId, existing.key);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[memory-entries] Failed to purge entry:", error);
    return NextResponse.json(
      { error: "Failed to purge memory entry" },
      { status: 500 },
    );
  }
}
