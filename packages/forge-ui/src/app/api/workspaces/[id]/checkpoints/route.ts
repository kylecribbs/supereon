import { NextRequest, NextResponse } from "next/server";
import { listCheckpoints, createCheckpoint } from "@/lib/checkpoints";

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
  const sessionId = url.searchParams.get("session_id") ?? undefined;

  try {
    const checkpoints = await listCheckpoints(workspaceId, sessionId);
    return NextResponse.json({ data: checkpoints });
  } catch (error) {
    console.error("[checkpoints] Failed to list:", error);
    return NextResponse.json({ error: "Failed to list checkpoints" }, { status: 500 });
  }
}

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
    const body = await request.json() as {
      session_id?: string;
      message_id?: string;
      description?: string;
      metadata?: Record<string, unknown>;
    };

    const checkpoint = await createCheckpoint({
      workspaceId,
      sessionId: body.session_id,
      messageId: body.message_id,
      description: body.description,
      metadata: body.metadata,
    });

    return NextResponse.json({ data: checkpoint }, { status: 201 });
  } catch (error) {
    console.error("[checkpoints] Failed to create:", error);
    return NextResponse.json({ error: "Failed to create checkpoint" }, { status: 500 });
  }
}
