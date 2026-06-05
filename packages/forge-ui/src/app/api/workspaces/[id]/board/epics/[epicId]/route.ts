import { NextRequest, NextResponse } from "next/server";
import { scrumService } from "@/lib/scrum-service";
import type { UpdateEpicInput } from "@/types";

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
    const epic = await scrumService.getEpic(epicId);
    if (!epic) {
      return NextResponse.json({ error: "Epic not found" }, { status: 404 });
    }
    return NextResponse.json({ epic });
  } catch (error) {
    console.error("[board/epics] Failed to get epic:", error);
    return NextResponse.json(
      { error: "Failed to get epic" },
      { status: 500 },
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; epicId: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { epicId } = await params;

  try {
    const body = (await request.json()) as UpdateEpicInput;
    const epic = await scrumService.updateEpic(epicId, body);
    if (!epic) {
      return NextResponse.json({ error: "Epic not found" }, { status: 404 });
    }
    return NextResponse.json({ epic });
  } catch (error) {
    console.error("[board/epics] Failed to update epic:", error);
    return NextResponse.json(
      { error: "Failed to update epic" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; epicId: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { epicId } = await params;

  try {
    await scrumService.deleteEpic(epicId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[board/epics] Failed to delete epic:", error);
    return NextResponse.json(
      { error: "Failed to delete epic" },
      { status: 500 },
    );
  }
}
