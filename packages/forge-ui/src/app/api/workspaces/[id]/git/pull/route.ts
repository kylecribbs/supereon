import { NextRequest, NextResponse } from "next/server";
import { gitPull } from "@/lib/workspace-git";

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
    const body = await request.json().catch(() => ({})) as {
      remote?: string;
      branch?: string;
    };

    const output = await gitPull(
      workspaceId,
      body.remote,
      body.branch,
    );

    return NextResponse.json({ data: { output } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Pull failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
