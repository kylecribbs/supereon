import { NextRequest, NextResponse } from "next/server";
import {
  updatePresence,
  getWorkspacePresence,
} from "@/lib/presence";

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
    const users = await getWorkspacePresence(workspaceId);
    return NextResponse.json({ data: users });
  } catch (error) {
    console.error("[presence] Failed to get presence:", error);
    return NextResponse.json({ data: [] });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = request.headers.get("x-user-id");
  const userName = request.headers.get("x-user-name") ?? "Unknown";
  const userEmail = request.headers.get("x-user-email") ?? "";
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: workspaceId } = await params;

  try {
    const body = await request.json().catch(() => ({}));
    await updatePresence({
      userId,
      userName,
      userEmail,
      workspaceId,
      currentPage: body.current_page,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[presence] Failed to update presence:", error);
    return NextResponse.json({ ok: true }); // Best-effort
  }
}
