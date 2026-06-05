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
    const summary = await scrumService.getBoardSummary(workspaceId);
    return NextResponse.json({ summary });
  } catch (error) {
    console.error("[board] Failed to get board summary:", error);
    return NextResponse.json(
      { error: "Failed to get board summary" },
      { status: 500 },
    );
  }
}
