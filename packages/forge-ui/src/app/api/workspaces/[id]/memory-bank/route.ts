import { NextRequest, NextResponse } from "next/server";
import {
  listMemoryEntries,
  createMemoryEntry,
} from "@/lib/memory-bank";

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
  const category = url.searchParams.get("category") ?? undefined;

  try {
    const entries = await listMemoryEntries(workspaceId, category);
    return NextResponse.json({ data: entries });
  } catch (error) {
    console.error("[memory-bank] Failed to list:", error);
    return NextResponse.json({ error: "Failed to list memory entries" }, { status: 500 });
  }
}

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
    const body = await request.json() as {
      title: string;
      content: string;
      category?: string;
    };

    if (!body.title || !body.content) {
      return NextResponse.json({ error: "title and content are required" }, { status: 400 });
    }

    const entry = await createMemoryEntry({
      workspaceId,
      title: body.title,
      content: body.content,
      category: (body.category as any) ?? "general",
      userId,
    });

    return NextResponse.json({ data: entry }, { status: 201 });
  } catch (error) {
    console.error("[memory-bank] Failed to create:", error);
    return NextResponse.json({ error: "Failed to create memory entry" }, { status: 500 });
  }
}
