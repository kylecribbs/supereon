import { NextRequest, NextResponse } from "next/server";
import { particlesService } from "@/lib/particles-service";
import type { PlanStatus } from "@/types";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; planId: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { planId } = await params;

  try {
    const plan = await particlesService.getPlan(planId);
    if (!plan) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    const progress = await particlesService.getPlanProgress(planId);

    return NextResponse.json({ plan, progress });
  } catch (error) {
    console.error("[plans] Failed to get plan:", error);
    return NextResponse.json({ error: "Failed to get plan" }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; planId: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { planId } = await params;

  try {
    const body = (await request.json()) as { status: PlanStatus };

    if (!body.status) {
      return NextResponse.json({ error: "Status is required" }, { status: 400 });
    }

    const validStatuses: PlanStatus[] = [
      "draft",
      "in_progress",
      "completed",
      "abandoned",
      "paused",
    ];
    if (!validStatuses.includes(body.status)) {
      return NextResponse.json(
        { error: `Invalid status. Must be one of: ${validStatuses.join(", ")}` },
        { status: 400 },
      );
    }

    const plan = await particlesService.updatePlanStatus(planId, body.status);
    if (!plan) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    return NextResponse.json({ plan });
  } catch (error) {
    console.error("[plans] Failed to update plan status:", error);
    return NextResponse.json({ error: "Failed to update plan status" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; planId: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { planId } = await params;

  try {
    await particlesService.deletePlan(planId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[plans] Failed to delete plan:", error);
    return NextResponse.json({ error: "Failed to delete plan" }, { status: 500 });
  }
}
