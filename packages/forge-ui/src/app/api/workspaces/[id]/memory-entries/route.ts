import { NextRequest, NextResponse } from "next/server";
import { memoryService } from "@/lib/memory-service";
import type { MemoryCategory } from "@/types";

/**
 * GET /api/workspaces/[id]/memory-entries
 *
 * List memory entries for the workspace. Supports optional category filtering
 * and a toggle for active-only entries.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: workspaceId } = await params;
  const url = new URL(request.url);
  const categoryParam = url.searchParams.get("category");
  const activeOnlyParam = url.searchParams.get("activeOnly");

  const category = (categoryParam as MemoryCategory | null) ?? undefined;
  const activeOnly = activeOnlyParam !== null ? activeOnlyParam !== "false" : true;

  try {
    const entries = await memoryService.list(workspaceId, category, activeOnly);
    return NextResponse.json({ entries });
  } catch (error) {
    console.error("[memory-entries] Failed to list entries:", error);
    return NextResponse.json(
      { error: "Failed to list memory entries" },
      { status: 500 },
    );
  }
}

/**
 * POST /api/workspaces/[id]/memory-entries
 *
 * Create or update (upsert) a memory entry by key.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: workspaceId } = await params;

  try {
    const body = (await request.json()) as {
      key: string;
      value: string;
      category?: MemoryCategory;
      confidence?: number;
      expires_at?: string;
    };

    if (!body.key || !body.value) {
      return NextResponse.json(
        { error: "key and value are required" },
        { status: 400 },
      );
    }

    const entry = await memoryService.upsert(
      workspaceId,
      {
        key: body.key,
        value: body.value,
        category: body.category,
        confidence: body.confidence,
        expires_at: body.expires_at,
      },
      userId,
    );

    return NextResponse.json(entry, { status: 201 });
  } catch (error) {
    console.error("[memory-entries] Failed to upsert entry:", error);
    return NextResponse.json(
      { error: "Failed to upsert memory entry" },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/workspaces/[id]/memory-entries
 *
 * Soft-delete a memory entry by key. The key can be provided in the request
 * body ({ key }) or as a query parameter (?key=xxx).
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: workspaceId } = await params;

  try {
    // Try query param first, then fall back to body
    const url = new URL(request.url);
    let key = url.searchParams.get("key");

    if (!key) {
      const body = (await request.json()) as { key?: string };
      key = body.key ?? null;
    }

    if (!key) {
      return NextResponse.json(
        { error: "key is required (provide as query param or in request body)" },
        { status: 400 },
      );
    }

    await memoryService.delete(workspaceId, key);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[memory-entries] Failed to delete entry:", error);
    return NextResponse.json(
      { error: "Failed to delete memory entry" },
      { status: 500 },
    );
  }
}
