import { NextRequest, NextResponse } from "next/server";
import { scrumService } from "@/lib/scrum-service";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; taskId: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { taskId } = await params;

  try {
    const dependencies = await scrumService.getDependencies(taskId);
    return NextResponse.json({ dependencies });
  } catch (error) {
    console.error(
      "[board/tasks/dependencies] Failed to get dependencies:",
      error,
    );
    return NextResponse.json(
      { error: "Failed to get dependencies" },
      { status: 500 },
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; taskId: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { taskId } = await params;

  try {
    const body = (await request.json()) as { depends_on_task_id: string };

    if (
      !body.depends_on_task_id ||
      typeof body.depends_on_task_id !== "string"
    ) {
      return NextResponse.json(
        { error: "depends_on_task_id is required" },
        { status: 400 },
      );
    }

    const dependency = await scrumService.addDependency(
      taskId,
      body.depends_on_task_id,
    );

    return NextResponse.json({ dependency }, { status: 201 });
  } catch (error) {
    console.error(
      "[board/tasks/dependencies] Failed to add dependency:",
      error,
    );
    return NextResponse.json(
      { error: "Failed to add dependency" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; taskId: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { taskId } = await params;

  try {
    const body = (await request.json()) as { depends_on_task_id: string };

    if (
      !body.depends_on_task_id ||
      typeof body.depends_on_task_id !== "string"
    ) {
      return NextResponse.json(
        { error: "depends_on_task_id is required" },
        { status: 400 },
      );
    }

    await scrumService.removeDependency(taskId, body.depends_on_task_id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error(
      "[board/tasks/dependencies] Failed to remove dependency:",
      error,
    );
    return NextResponse.json(
      { error: "Failed to remove dependency" },
      { status: 500 },
    );
  }
}
