import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import type { AISession } from "@/types";

interface SessionRow {
  id: string;
  workspace_id: string;
  title: string | null;
  status: string;
  agent_mode: string;
  created_at: string;
  updated_at: string;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const rows = await query<SessionRow>(
      `SELECT id, workspace_id, title, status, agent_mode, created_at, updated_at
       FROM forge_ui.ai_sessions
       WHERE workspace_id = $1 AND user_id = $2
       ORDER BY updated_at DESC`,
      [id, userId],
    );

    const sessions: AISession[] = rows.map((row) => ({
      id: row.id,
      workspace_id: row.workspace_id,
      user_id: userId,
      title: row.title,
      messages: [],
      tool_calls: [],
      model: null,
      agent_mode: row.agent_mode,
      status: row.status as AISession["status"],
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));

    return NextResponse.json({ sessions });
  } catch (error) {
    console.error("[sessions] Failed to list sessions:", error);
    return NextResponse.json(
      { error: "Failed to list sessions" },
      { status: 500 },
    );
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

  const { id } = await params;

  try {
    const body = (await request.json()) as {
      title?: string;
      agentMode?: string;
    };
    const title = body.title ?? null;
    const agentMode = body.agentMode ?? "code";

    const session = await queryOne<AISession>(
      `INSERT INTO forge_ui.ai_sessions (workspace_id, user_id, title, agent_mode, messages, tool_calls, status)
       VALUES ($1, $2, $3, $4, '[]'::jsonb, '[]'::jsonb, 'active')
       RETURNING id, workspace_id, user_id, title, messages, tool_calls, model, agent_mode, status, created_at, updated_at`,
      [id, userId, title, agentMode],
    );

    if (!session) {
      return NextResponse.json(
        { error: "Failed to create session" },
        { status: 500 },
      );
    }

    return NextResponse.json(session, { status: 201 });
  } catch (error) {
    console.error("[sessions] Failed to create session:", error);
    return NextResponse.json(
      { error: "Failed to create session" },
      { status: 500 },
    );
  }
}
