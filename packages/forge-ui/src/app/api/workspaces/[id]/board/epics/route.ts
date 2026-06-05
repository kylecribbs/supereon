import { NextRequest, NextResponse } from "next/server";
import { scrumService } from "@/lib/scrum-service";
import type { ScrumStatus, CreateEpicInput } from "@/types";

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
  const statusParam = url.searchParams.get("status");
  const status = (statusParam as ScrumStatus) ?? undefined;

  try {
    const epics = await scrumService.listEpics(workspaceId, status);
    return NextResponse.json({ epics });
  } catch (error) {
    console.error("[board/epics] Failed to list epics:", error);
    return NextResponse.json(
      { error: "Failed to list epics" },
      { status: 500 },
    );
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
    const body = (await request.json()) as CreateEpicInput & {
      session_id?: string;
    };

    if (!body.title || typeof body.title !== "string" || !body.title.trim()) {
      return NextResponse.json(
        { error: "Title is required" },
        { status: 400 },
      );
    }

    const epic = await scrumService.createEpic(
      workspaceId,
      {
        title: body.title.trim(),
        description: body.description,
        status: body.status,
        priority: body.priority,
        sort_order: body.sort_order,
      },
      userId,
      body.session_id,
    );

    return NextResponse.json({ epic }, { status: 201 });
  } catch (error) {
    console.error("[board/epics] Failed to create epic:", error);
    return NextResponse.json(
      { error: "Failed to create epic" },
      { status: 500 },
    );
  }
}
