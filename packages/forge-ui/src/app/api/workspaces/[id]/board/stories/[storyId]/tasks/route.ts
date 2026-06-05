import { NextRequest, NextResponse } from "next/server";
import { scrumService } from "@/lib/scrum-service";
import type { CreateTaskInput } from "@/types";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; storyId: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { storyId } = await params;

  try {
    const tasks = await scrumService.listTasks(storyId);
    return NextResponse.json({ tasks });
  } catch (error) {
    console.error("[board/stories/tasks] Failed to list tasks:", error);
    return NextResponse.json(
      { error: "Failed to list tasks" },
      { status: 500 },
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; storyId: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: workspaceId, storyId } = await params;

  try {
    const body = (await request.json()) as CreateTaskInput & {
      epic_id: string;
      session_id?: string;
    };

    if (!body.title || typeof body.title !== "string" || !body.title.trim()) {
      return NextResponse.json(
        { error: "Title is required" },
        { status: 400 },
      );
    }

    if (!body.epic_id || typeof body.epic_id !== "string") {
      return NextResponse.json(
        { error: "epic_id is required" },
        { status: 400 },
      );
    }

    const task = await scrumService.createTask(
      storyId,
      body.epic_id,
      workspaceId,
      {
        title: body.title.trim(),
        description: body.description,
        status: body.status,
        priority: body.priority,
        sort_order: body.sort_order,
        agent_slug: body.agent_slug,
        agent_override: body.agent_override,
      },
      userId,
      body.session_id,
    );

    return NextResponse.json({ task }, { status: 201 });
  } catch (error) {
    console.error("[board/stories/tasks] Failed to create task:", error);
    return NextResponse.json(
      { error: "Failed to create task" },
      { status: 500 },
    );
  }
}
