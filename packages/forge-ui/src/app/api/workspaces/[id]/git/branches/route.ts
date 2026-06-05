import { NextRequest, NextResponse } from "next/server";
import {
  getGitBranches,
  createBranch,
  switchBranch,
  deleteBranch,
} from "@/lib/workspace-git";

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
    const branches = await getGitBranches(workspaceId);
    return NextResponse.json({ data: branches });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to list branches";
    return NextResponse.json({ error: message }, { status: 500 });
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
      name: string;
      action?: "create" | "switch" | "delete";
    };

    if (!body.name) {
      return NextResponse.json({ error: "Branch name is required" }, { status: 400 });
    }

    const action = body.action ?? "create";

    if (action === "create") {
      await createBranch(workspaceId, body.name);
    } else if (action === "switch") {
      await switchBranch(workspaceId, body.name);
    } else if (action === "delete") {
      await deleteBranch(workspaceId, body.name);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Branch operation failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
