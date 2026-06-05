import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import type { AISession } from "@/types";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; sid: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, sid } = await params;

  try {
    const session = await queryOne<AISession>(
      `SELECT id, workspace_id, user_id, title, messages, tool_calls, model, agent_mode, status, created_at, updated_at
       FROM forge_ui.ai_sessions
       WHERE id = $1 AND workspace_id = $2`,
      [sid, id],
    );

    if (!session) {
      return NextResponse.json(
        { error: "Session not found" },
        { status: 404 },
      );
    }

    if (session.user_id !== userId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    return NextResponse.json({ data: session });
  } catch (error) {
    console.error("[session] Failed to get session:", error);
    return NextResponse.json(
      { error: "Failed to get session" },
      { status: 500 },
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; sid: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, sid } = await params;

  try {
    // Verify the session exists and belongs to the user
    const existing = await queryOne<{ id: string; user_id: string }>(
      `SELECT id, user_id FROM forge_ui.ai_sessions WHERE id = $1 AND workspace_id = $2`,
      [sid, id],
    );

    if (!existing) {
      return NextResponse.json(
        { error: "Session not found" },
        { status: 404 },
      );
    }

    if (existing.user_id !== userId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = (await request.json()) as {
      title?: string;
      status?: string;
      agentMode?: string;
    };

    // Build the dynamic SET clause
    const setClauses: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    if (body.title !== undefined) {
      setClauses.push(`title = $${paramIndex++}`);
      values.push(body.title);
    }
    if (body.status !== undefined) {
      setClauses.push(`status = $${paramIndex++}`);
      values.push(body.status);
    }
    if (body.agentMode !== undefined) {
      setClauses.push(`agent_mode = $${paramIndex++}`);
      values.push(body.agentMode);
    }

    if (setClauses.length === 0) {
      // Nothing to update; return the existing session
      const session = await queryOne<AISession>(
        `SELECT id, workspace_id, user_id, title, messages, tool_calls, model, agent_mode, status, created_at, updated_at
         FROM forge_ui.ai_sessions
         WHERE id = $1`,
        [sid],
      );
      return NextResponse.json({ data: session });
    }

    setClauses.push(`updated_at = NOW()`);
    values.push(sid);

    const session = await queryOne<AISession>(
      `UPDATE forge_ui.ai_sessions
       SET ${setClauses.join(", ")}
       WHERE id = $${paramIndex}
       RETURNING id, workspace_id, user_id, title, messages, tool_calls, model, agent_mode, status, created_at, updated_at`,
      values,
    );

    return NextResponse.json({ data: session });
  } catch (error) {
    console.error("[session] Failed to update session:", error);
    return NextResponse.json(
      { error: "Failed to update session" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; sid: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, sid } = await params;

  try {
    const existing = await queryOne<{ id: string; user_id: string }>(
      `SELECT id, user_id FROM forge_ui.ai_sessions WHERE id = $1 AND workspace_id = $2`,
      [sid, id],
    );

    if (!existing) {
      return NextResponse.json(
        { error: "Session not found" },
        { status: 404 },
      );
    }

    if (existing.user_id !== userId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Soft-delete: mark as deleted instead of removing the row
    await query(
      `UPDATE forge_ui.ai_sessions SET status = 'deleted', updated_at = NOW() WHERE id = $1`,
      [sid],
    );

    return NextResponse.json({
      data: { message: "Session deleted", id: sid },
    });
  } catch (error) {
    console.error("[session] Failed to delete session:", error);
    return NextResponse.json(
      { error: "Failed to delete session" },
      { status: 500 },
    );
  }
}
