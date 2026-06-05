import { NextRequest, NextResponse } from "next/server";
import { gitCommit } from "@/lib/workspace-git";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = request.headers.get("x-user-id");
  const userName = request.headers.get("x-user-name");
  const userEmail = request.headers.get("x-user-email");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: workspaceId } = await params;

  try {
    const body = await request.json() as { message: string };
    if (!body.message || typeof body.message !== "string") {
      return NextResponse.json({ error: "message is required" }, { status: 400 });
    }

    const commit = await gitCommit(
      workspaceId,
      body.message,
      userName ?? undefined,
      userEmail ?? undefined,
    );

    return NextResponse.json({ data: commit }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to commit";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
