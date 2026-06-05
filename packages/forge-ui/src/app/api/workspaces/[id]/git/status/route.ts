import { NextRequest, NextResponse } from "next/server";
import { getGitStatus } from "@/lib/workspace-git";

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
    const status = await getGitStatus(workspaceId);
    return NextResponse.json({ data: status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to get git status";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
