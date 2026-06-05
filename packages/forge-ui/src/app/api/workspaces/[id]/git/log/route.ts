import { NextRequest, NextResponse } from "next/server";
import { getGitLog } from "@/lib/workspace-git";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: workspaceId } = await params;
  const url = new URL(request.url);
  const maxCount = parseInt(url.searchParams.get("max_count") ?? "50", 10);
  const branch = url.searchParams.get("branch") ?? undefined;

  try {
    const commits = await getGitLog(workspaceId, maxCount, branch);
    return NextResponse.json({ data: commits });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to get git log";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
