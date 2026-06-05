import { NextRequest, NextResponse } from "next/server";
import { scrumService } from "@/lib/scrum-service";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: workspaceId } = await params;

  try {
    const task = await scrumService.getNextTask(workspaceId);
    return NextResponse.json({ task });
  } catch (error) {
    console.error("[board/next-task] Failed to get next task:", error);
    return NextResponse.json(
      { error: "Failed to get next task" },
      { status: 500 },
    );
  }
}
