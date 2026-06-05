import { NextRequest, NextResponse } from "next/server";
import { query as dbQuery } from "@/lib/db";
import { getCurrentUserId, errorResponse } from "@/lib/api-helpers";
import { updateWorkspaceControl, getWorkspaceControls } from "@/lib/compliance";

// ── PATCH /api/workspaces/[id]/compliance/[controlId] — Update control status ──
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; controlId: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) return errorResponse("Unauthorized", 401);

  const { id: workspaceId, controlId } = await params;

  try {
    const body = (await request.json()) as {
      status: string;
      notes?: string;
    };

    if (!body.status) {
      return errorResponse("Missing required field: status", 400);
    }

    const validStatuses = ["implemented", "partial", "planned", "not_implemented"];
    if (!validStatuses.includes(body.status)) {
      return errorResponse(
        `Invalid status. Must be one of: ${validStatuses.join(", ")}`,
        400,
      );
    }

    await updateWorkspaceControl(
      workspaceId,
      controlId,
      body.status,
      body.notes ?? "",
      userId,
    );

    // Log the compliance update activity
    await dbQuery(
      `INSERT INTO forge_ui.workspace_activity (workspace_id, user_id, action, details)
       VALUES ($1, $2, 'compliance_updated', $3::jsonb)`,
      [
        workspaceId,
        userId,
        JSON.stringify({
          control_id: controlId,
          status: body.status,
          notes: body.notes ?? null,
        }),
      ],
    );

    // Return the updated controls list (includes effective status)
    const controls = await getWorkspaceControls(workspaceId);
    const updatedControl = controls.find((c) => c.id === controlId);

    if (!updatedControl) {
      return errorResponse("Control not found", 404);
    }

    return NextResponse.json({ data: updatedControl });
  } catch (error) {
    console.error("[compliance] Failed to update control:", error);
    return NextResponse.json(
      { error: "Failed to update control status" },
      { status: 500 },
    );
  }
}
