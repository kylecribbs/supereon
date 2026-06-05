import { query, queryOne } from "@/lib/db";
import type { WorkspaceResourceBinding } from "@/types";
import { NextRequest, NextResponse } from "next/server";

// ── GET /api/workspaces/[id]/resources — List all active resource bindings ──
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const userId = request.headers.get("x-user-id");
    if (!userId) {
      return NextResponse.json(
        { error: { code: "401", message: "Unauthorized" } },
        { status: 401 },
      );
    }

    const { id: workspaceId } = await params;

    const workspace = await queryOne<{ id: string }>(
      "SELECT id FROM forge_ui.workspaces WHERE id = $1",
      [workspaceId],
    );
    if (!workspace) {
      return NextResponse.json(
        { error: { code: "404", message: "Workspace not found" } },
        { status: 404 },
      );
    }

    const bindings = await query<WorkspaceResourceBinding>(
      `SELECT rb.*,
        CASE
          WHEN rb.resource_type = 'database' THEN dp.name
          WHEN rb.resource_type = 'cluster' THEN cr.name
          ELSE NULL
        END as resource_name,
        CASE
          WHEN rb.resource_type = 'database' THEN jsonb_build_object('host', dp.host, 'port', dp.port, 'database', dp.database, 'provider_type', dp.provider_type)
          WHEN rb.resource_type = 'cluster' THEN jsonb_build_object('endpoint', cr.endpoint, 'region', cr.region)
          ELSE '{}'
        END as resource_details
      FROM forge_ui.workspace_resource_bindings rb
      LEFT JOIN forge_ui.db_providers dp ON dp.id = rb.resource_id::uuid AND rb.resource_type = 'database'
      LEFT JOIN forge_ui.cluster_registries cr ON cr.id = rb.resource_id::uuid AND rb.resource_type = 'cluster'
      WHERE rb.workspace_id = $1 AND rb.is_active = true
      ORDER BY rb.created_at DESC`,
      [workspaceId],
    );

    return NextResponse.json({ bindings });
  } catch (error) {
    console.error("[workspaces/resources] GET error:", error);
    return NextResponse.json(
      {
        error: {
          code: "500",
          message:
            error instanceof Error
              ? error.message
              : "Failed to list resource bindings",
        },
      },
      { status: 500 },
    );
  }
}

// ── POST /api/workspaces/[id]/resources — Bind a resource to the workspace ──
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const userId = request.headers.get("x-user-id");
    if (!userId) {
      return NextResponse.json(
        { error: { code: "401", message: "Unauthorized" } },
        { status: 401 },
      );
    }

    const { id: workspaceId } = await params;

    const workspace = await queryOne<{ id: string }>(
      "SELECT id FROM forge_ui.workspaces WHERE id = $1",
      [workspaceId],
    );
    if (!workspace) {
      return NextResponse.json(
        { error: { code: "404", message: "Workspace not found" } },
        { status: 404 },
      );
    }

    let body: {
      resourceType?: string;
      resourceId?: string;
      role?: string;
      contextPrompt?: string;
      config?: Record<string, unknown>;
    };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: { code: "400", message: "Invalid JSON body" } },
        { status: 400 },
      );
    }

    if (!body.resourceType || typeof body.resourceType !== "string") {
      return NextResponse.json(
        { error: { code: "400", message: "resourceType is required" } },
        { status: 400 },
      );
    }

    if (!body.resourceId || typeof body.resourceId !== "string") {
      return NextResponse.json(
        { error: { code: "400", message: "resourceId is required" } },
        { status: 400 },
      );
    }

    const resourceType = body.resourceType;
    const resourceId = body.resourceId;
    const role = body.role ?? "default";
    const contextPrompt = body.contextPrompt ?? null;
    const config = body.config ?? {};

    // Validate the referenced resource exists and is active
    if (resourceType === "database") {
      const provider = await queryOne<{ id: string }>(
        "SELECT id FROM forge_ui.db_providers WHERE id = $1 AND is_active = true",
        [resourceId],
      );
      if (!provider) {
        return NextResponse.json(
          { error: { code: "404", message: "Database provider not found" } },
          { status: 404 },
        );
      }
    } else if (resourceType === "cluster") {
      const cluster = await queryOne<{ id: string }>(
        "SELECT id FROM forge_ui.cluster_registries WHERE id = $1 AND is_active = true",
        [resourceId],
      );
      if (!cluster) {
        return NextResponse.json(
          { error: { code: "404", message: "Cluster not found" } },
          { status: 404 },
        );
      }
    }

    // UPSERT: insert or update on conflict (workspace_id, resource_type, role)
    const binding = await queryOne<WorkspaceResourceBinding>(
      `INSERT INTO forge_ui.workspace_resource_bindings
         (workspace_id, resource_type, resource_id, role, context_prompt, config, bound_by, updated_at)
       VALUES ($1, $2, $3::uuid, $4, $5, $6::jsonb, $7, NOW())
       ON CONFLICT (workspace_id, resource_type, role)
       DO UPDATE SET
         resource_id   = EXCLUDED.resource_id,
         context_prompt = EXCLUDED.context_prompt,
         config        = EXCLUDED.config,
         bound_by      = EXCLUDED.bound_by,
         is_active     = true,
         updated_at    = NOW()
       RETURNING *`,
      [
        workspaceId,
        resourceType,
        resourceId,
        role,
        contextPrompt,
        JSON.stringify(config),
        userId,
      ],
    );

    if (!binding) {
      return NextResponse.json(
        { error: { code: "500", message: "Failed to bind resource" } },
        { status: 500 },
      );
    }

    return NextResponse.json(binding, { status: 201 });
  } catch (error) {
    console.error("[workspaces/resources] POST error:", error);
    return NextResponse.json(
      {
        error: {
          code: "500",
          message:
            error instanceof Error
              ? error.message
              : "Failed to bind resource",
        },
      },
      { status: 500 },
    );
  }
}

// ── DELETE /api/workspaces/[id]/resources — Unbind (soft-delete) a resource ──
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const userId = request.headers.get("x-user-id");
    if (!userId) {
      return NextResponse.json(
        { error: { code: "401", message: "Unauthorized" } },
        { status: 401 },
      );
    }

    const { id: workspaceId } = await params;

    const workspace = await queryOne<{ id: string }>(
      "SELECT id FROM forge_ui.workspaces WHERE id = $1",
      [workspaceId],
    );
    if (!workspace) {
      return NextResponse.json(
        { error: { code: "404", message: "Workspace not found" } },
        { status: 404 },
      );
    }

    let body: {
      resourceType?: string;
      resourceId?: string;
      role?: string;
    };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: { code: "400", message: "Invalid JSON body" } },
        { status: 400 },
      );
    }

    if (!body.resourceType || typeof body.resourceType !== "string") {
      return NextResponse.json(
        { error: { code: "400", message: "resourceType is required" } },
        { status: 400 },
      );
    }

    const resourceType = body.resourceType;
    const resourceId = body.resourceId ?? null;
    const role = body.role ?? null;

    // Soft-delete: set is_active to false
    await query(
      `UPDATE forge_ui.workspace_resource_bindings
       SET is_active = false, updated_at = NOW()
       WHERE workspace_id = $1
         AND resource_type = $2
         AND ($3::uuid IS NULL OR resource_id = $3::uuid)
         AND ($4::text IS NULL OR role = $4)`,
      [workspaceId, resourceType, resourceId, role],
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[workspaces/resources] DELETE error:", error);
    return NextResponse.json(
      {
        error: {
          code: "500",
          message:
            error instanceof Error
              ? error.message
              : "Failed to unbind resource",
        },
      },
      { status: 500 },
    );
  }
}
