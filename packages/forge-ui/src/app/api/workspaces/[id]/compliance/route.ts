import { NextRequest, NextResponse } from "next/server";
import { query as dbQuery, queryOne } from "@/lib/db";
import { gatewayClient } from "@/lib/gateway-client";
import { getCurrentUserId, errorResponse } from "@/lib/api-helpers";
import {
  getWorkspaceControls,
  getComplianceSummary,
  runComplianceCheck,
} from "@/lib/compliance";
import type { Workspace } from "@/types";

// ── GET /api/workspaces/[id]/compliance — Fetch compliance data ──
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const workspaceId = (await params).id;

  try {
    const [controls, summary] = await Promise.all([
      getWorkspaceControls(workspaceId),
      getComplianceSummary(workspaceId),
    ]);

    // Try to fetch drift from gateway (non-critical — swallow errors)
    let drift: Array<{ control_id: string; expected: string; actual: string }> = [];
    try {
      drift = await gatewayClient.getComplianceDrift();
    } catch {
      // Gateway not available — drift data is optional
    }

    return NextResponse.json({
      data: { summary, controls, drift },
    });
  } catch (error) {
    console.error("[compliance] Failed to get compliance data:", error);
    return NextResponse.json(
      { error: "Failed to get compliance data" },
      { status: 500 },
    );
  }
}

// ── POST /api/workspaces/[id]/compliance — Run compliance check ──
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) return errorResponse("Unauthorized", 401);

  const workspaceId = (await params).id;

  try {
    // Fetch workspace to get slug/app name for gateway
    const workspace = await queryOne<Pick<Workspace, "slug">>(
      "SELECT slug FROM forge_ui.workspaces WHERE id = $1",
      [workspaceId],
    );

    if (!workspace) {
      return errorResponse("Workspace not found", 404);
    }

    const appName = workspace.slug;
    const result = await runComplianceCheck(workspaceId, appName);

    // Log the compliance check activity
    await dbQuery(
      `INSERT INTO forge_ui.workspace_activity (workspace_id, user_id, action, details)
       VALUES ($1, $2, 'compliance_check', $3::jsonb)`,
      [
        workspaceId,
        userId,
        JSON.stringify({
          checked: result.checked,
          updated: result.updated,
        }),
      ],
    );

    // Return fresh summary after the check
    const summary = await getComplianceSummary(workspaceId);

    return NextResponse.json({
      data: {
        message: "Compliance check completed",
        checked: result.checked,
        updated: result.updated,
        summary,
      },
    });
  } catch (error) {
    console.error("[compliance] Failed to run compliance check:", error);
    return NextResponse.json(
      { error: "Failed to run compliance check" },
      { status: 500 },
    );
  }
}
