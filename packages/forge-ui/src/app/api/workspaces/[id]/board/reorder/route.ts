import { NextRequest, NextResponse } from "next/server";
import { scrumService } from "@/lib/scrum-service";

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
      type: "epic" | "story" | "task";
      parent_id?: string;
      ids: string[];
    };

    if (!body.type || !["epic", "story", "task"].includes(body.type)) {
      return NextResponse.json(
        {
          error:
            "Invalid type. Must be one of: epic, story, task",
        },
        { status: 400 },
      );
    }

    if (!Array.isArray(body.ids) || body.ids.length === 0) {
      return NextResponse.json(
        { error: "ids must be a non-empty array" },
        { status: 400 },
      );
    }

    switch (body.type) {
      case "epic":
        await scrumService.reorderEpics(workspaceId, body.ids);
        break;
      case "story": {
        if (!body.parent_id) {
          return NextResponse.json(
            {
              error:
                "parent_id (epicId) is required when reordering stories",
            },
            { status: 400 },
          );
        }
        await scrumService.reorderStories(body.parent_id, body.ids);
        break;
      }
      case "task": {
        if (!body.parent_id) {
          return NextResponse.json(
            {
              error:
                "parent_id (storyId) is required when reordering tasks",
            },
            { status: 400 },
          );
        }
        await scrumService.reorderTasks(body.parent_id, body.ids);
        break;
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[board/reorder] Failed to reorder:", error);
    return NextResponse.json(
      { error: "Failed to reorder" },
      { status: 500 },
    );
  }
}
