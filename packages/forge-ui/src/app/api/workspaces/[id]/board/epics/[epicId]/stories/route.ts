import { NextRequest, NextResponse } from "next/server";
import { scrumService } from "@/lib/scrum-service";
import type { CreateStoryInput } from "@/types";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; epicId: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { epicId } = await params;

  try {
    const stories = await scrumService.listStories(epicId);
    return NextResponse.json({ stories });
  } catch (error) {
    console.error("[board/epics/stories] Failed to list stories:", error);
    return NextResponse.json(
      { error: "Failed to list stories" },
      { status: 500 },
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; epicId: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: workspaceId, epicId } = await params;

  try {
    const body = (await request.json()) as CreateStoryInput & {
      session_id?: string;
    };

    if (!body.title || typeof body.title !== "string" || !body.title.trim()) {
      return NextResponse.json(
        { error: "Title is required" },
        { status: 400 },
      );
    }

    const story = await scrumService.createStory(
      epicId,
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

    return NextResponse.json({ story }, { status: 201 });
  } catch (error) {
    console.error("[board/epics/stories] Failed to create story:", error);
    return NextResponse.json(
      { error: "Failed to create story" },
      { status: 500 },
    );
  }
}
