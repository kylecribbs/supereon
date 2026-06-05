import { NextRequest, NextResponse } from "next/server";
import { particlesService } from "@/lib/particles-service";
import type { PlanStatus, CreatePlanInput } from "@/types";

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
  const statusParam = url.searchParams.get("status");
  const status = (statusParam as PlanStatus) ?? undefined;

  try {
    const plans = await particlesService.listPlans(workspaceId, status);
    return NextResponse.json({ plans });
  } catch (error) {
    console.error("[plans] Failed to list:", error);
    return NextResponse.json({ error: "Failed to list plans" }, { status: 500 });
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
    const body = (await request.json()) as CreatePlanInput & {
      session_id?: string;
    };

    const plan = await particlesService.createPlan(
      workspaceId,
      {
        title: body.title,
        description: body.description,
        source: body.source,
        steps: body.steps,
      },
      userId,
      body.session_id,
    );

    return NextResponse.json({ plan }, { status: 201 });
  } catch (error) {
    console.error("[plans] Failed to create:", error);
    return NextResponse.json({ error: "Failed to create plan" }, { status: 500 });
  }
}
