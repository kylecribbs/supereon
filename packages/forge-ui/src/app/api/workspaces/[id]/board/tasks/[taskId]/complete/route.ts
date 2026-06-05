import { NextRequest, NextResponse } from "next/server";
import { scrumService } from "@/lib/scrum-service";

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
    const body = (await request.json()) as {
      result_summary: string;
      file_changes?: Array<{ path: string; action: string }>;
      output?: string;
    };

    if (
      !body.result_summary ||
      typeof body.result_summary !== "string" ||
      !body.result_summary.trim()
    ) {
      return NextResponse.json(
        { error: "result_summary is required" },
        { status: 400 },
      );
    }

    const task = await scrumService.completeTask(
      taskId,
      body.result_summary.trim(),
      body.file_changes,
      body.output,
    );

    if (!task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }

    return NextResponse.json({ task });
  } catch (error) {
    console.error("[board/tasks/complete] Failed to complete task:", error);
    return NextResponse.json(
      { error: "Failed to complete task" },
      { status: 500 },
    );
  }
}
