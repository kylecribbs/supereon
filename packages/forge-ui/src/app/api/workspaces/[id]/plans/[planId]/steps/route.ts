import { NextRequest, NextResponse } from "next/server";
import { particlesService } from "@/lib/particles-service";
import type { CreateStepInput, UpdateStepInput } from "@/types";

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
    const steps = await particlesService.listSteps(planId);
    return NextResponse.json({ steps });
  } catch (error) {
    console.error("[steps] Failed to list:", error);
    return NextResponse.json({ error: "Failed to list steps" }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; planId: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { planId } = await params;

  try {
    const body = (await request.json()) as { steps: CreateStepInput[] };

    if (!body.steps || !Array.isArray(body.steps) || body.steps.length === 0) {
      return NextResponse.json(
        { error: "Steps array is required and must contain at least one step" },
        { status: 400 },
      );
    }

    const steps = await particlesService.addSteps(planId, body.steps);
    return NextResponse.json({ steps }, { status: 201 });
  } catch (error) {
    console.error("[steps] Failed to create:", error);
    return NextResponse.json({ error: "Failed to create steps" }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  _params: { params: Promise<{ id: string; planId: string }> },
) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const stepId = url.searchParams.get("stepId");

  if (!stepId) {
    return NextResponse.json(
      { error: "stepId query parameter is required" },
      { status: 400 },
    );
  }

  try {
    const body = (await request.json()) as UpdateStepInput;

    if (Object.keys(body).length === 0) {
      return NextResponse.json(
        { error: "At least one field to update is required" },
        { status: 400 },
      );
    }

    const step = await particlesService.updateStep(stepId, body);
    if (!step) {
      return NextResponse.json({ error: "Step not found" }, { status: 404 });
    }

    return NextResponse.json({ step });
  } catch (error) {
    console.error("[steps] Failed to update step:", error);
    return NextResponse.json({ error: "Failed to update step" }, { status: 500 });
  }
}
