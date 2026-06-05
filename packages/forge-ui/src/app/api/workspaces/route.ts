import { query, queryOne } from "@/lib/db";
import { slugify } from "@/lib/utils";
import { getCurrentUserId, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { initPipeline } from "@/lib/pipeline";
import { getK8sClient } from "@/lib/k8s-client";
import type { Workspace, CreateWorkspaceInput } from "@/types";

// ── GET /api/workspaces — List workspaces for current user ──
export async function GET() {
  const userId = await getCurrentUserId();
  if (!userId) {
    return errorResponse("Unauthorized", 401);
  }

  const rows = await query<Workspace>(
    `SELECT w.* FROM forge_ui.workspaces w
     LEFT JOIN forge_ui.workspace_members wm ON w.id = wm.workspace_id
     WHERE w.owner_id = $1 OR wm.user_id = $1
     GROUP BY w.id ORDER BY w.updated_at DESC`,
    [userId],
  );

  return jsonResponse({ data: rows });
}

// ── POST /api/workspaces — Create a new workspace ──
export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return errorResponse("Unauthorized", 401);
  }

  let body: CreateWorkspaceInput;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Invalid JSON body", 400);
  }

  if (!body.name || typeof body.name !== "string" || body.name.trim().length === 0) {
    return errorResponse("Name is required", 400);
  }

  const name = body.name.trim();
  const description = body.description?.trim() ?? null;
  const template = body.template?.trim() ?? null;

  // Generate slug, handle duplicates by appending timestamp
  let slug = slugify(name);
  if (!slug) {
    return errorResponse("Name must contain alphanumeric characters", 400);
  }

  const existing = await queryOne<{ id: string }>(
    "SELECT id FROM forge_ui.workspaces WHERE slug = $1",
    [slug],
  );

  if (existing) {
    slug = `${slug}-${Date.now()}`;
  }

  // Create workspace and add owner as member in a transaction
  const workspace = await queryOne<Workspace>(
    `INSERT INTO forge_ui.workspaces (name, slug, description, owner_id, template, status)
     VALUES ($1, $2, $3, $4, $5, 'creating')
     RETURNING *`,
    [name, slug, description, userId, template],
  );

  if (!workspace) {
    return errorResponse("Failed to create workspace", 500);
  }

  // Add owner as member
  await query(
    `INSERT INTO forge_ui.workspace_members (workspace_id, user_id, role)
     VALUES ($1, $2, 'owner')`,
    [workspace.id, userId],
  );

  // Initialize default pipeline stages
  await initPipeline(workspace.id);

  // Set deploy targets (from form selection, or auto-create for local cluster)
  const deployTargetsInput = (body as any).deploy_targets as
    | Array<{ cluster_id: string; environment: string }>
    | undefined;

  if (deployTargetsInput && deployTargetsInput.length > 0) {
    // User selected specific clusters in the creation form
    try {
      const { setDeployTarget } = await import("@/lib/cluster-registry");
      for (const target of deployTargetsInput) {
        await setDeployTarget(workspace.id, {
          cluster_id: target.cluster_id,
          environment: target.environment as any,
          namespace: `forge-${slug}-${target.environment}`,
        });
      }
    } catch (err) {
      console.warn(`[forge-ui] Failed to set deploy targets for workspace ${workspace.id}:`, err);
    }
  } else {
    // No selection — auto-create deploy targets for local cluster (OOTB)
    try {
      const { autoCreateDeployTargets } = await import("@/lib/cluster-registry");
      await autoCreateDeployTargets(workspace.id, slug);
    } catch (err) {
      console.warn(`[forge-ui] Failed to auto-create deploy targets for workspace ${workspace.id}:`, err);
      // Non-fatal — admin can configure deploy targets manually
    }
  }

  // ── K8s lifecycle: create namespace and deploy agent ──
  const k8s = getK8sClient();
  let errorEncountered = false;

  try {
    // 1. Create K8s namespace
    const { namespace: k8sNamespace } = await k8s.createWorkspaceNamespace(slug);
    await query(
      `UPDATE forge_ui.workspaces SET k8s_namespace = $1, updated_at = NOW() WHERE id = $2`,
      [k8sNamespace, workspace.id],
    );

    // 2. Deploy workspace agent + code-server
    const result = await k8s.deployWorkspaceAgent(k8sNamespace, slug);
    await query(
      `UPDATE forge_ui.workspaces SET agent_url = $1, agent_token = $2, container_pod = $3, opencode_url = $4, ide_url = $5, updated_at = NOW() WHERE id = $6`,
      [result.agentUrl, result.agentToken, result.podName, result.ideUrl, result.ideUrl, workspace.id],
    );

    // 3. Wait for pod to be ready, then initialize git repo + README
    try {
      // Wait up to 60 seconds for the pod to be ready
      let podReady = false;
      for (let i = 0; i < 12; i++) {
        await new Promise((r) => setTimeout(r, 5000));
        const podStatus = await k8s.getPodStatus(k8sNamespace, result.podName);
        if (podStatus === "running") {
          podReady = true;
          break;
        }
      }

      if (podReady) {
        // Initialize git repo with a README
        const safeName = name.replace(/"/g, '\\"');
        const safeDesc = (description || "A SecureAI Forge workspace.").replace(/"/g, '\\"');
        await k8s.execCommand(
          k8sNamespace,
          result.podName,
          `sh -c 'cd /workspace && git init && git config --global --add safe.directory /workspace && git config --global user.email "forge@secureai.local" && git config --global user.name "SecureAI Forge" && echo "# ${safeName}" > README.md && echo "" >> README.md && echo "${safeDesc}" >> README.md && echo "" >> README.md && echo "Created with SecureAI Forge." >> README.md && git add README.md && git commit -m "Initial commit from SecureAI Forge"'`,
        );
        console.log(`[forge-ui] Initialized git repo in workspace ${workspace.id}`);
      } else {
        console.warn(`[forge-ui] Pod not ready after 60s, skipping git init for workspace ${workspace.id}`);
      }
    } catch (initErr) {
      console.warn(`[forge-ui] Git init failed for workspace ${workspace.id}:`, initErr);
      // Non-fatal — workspace is still usable
    }
  } catch (err) {
    errorEncountered = true;
    console.error(`[forge-ui] K8s provisioning failed for workspace ${workspace.id}:`, err);
    // Don't fail the overall create — workspace is still usable in DB
  }

  // Update workspace status (ready if K8s succeeded, still 'creating' if it failed)
  const finalStatus = errorEncountered ? "creating" : "running";
  const finalWorkspace = await queryOne<Workspace>(
    `UPDATE forge_ui.workspaces SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
    [finalStatus, workspace.id],
  );

  // Log activity
  await query(
    `INSERT INTO forge_ui.workspace_activity (workspace_id, user_id, action, details)
     VALUES ($1, $2, 'created', $3)`,
    [
      workspace.id,
      userId,
      JSON.stringify({
        name,
        template,
        k8s_provisioned: !errorEncountered,
      }),
    ],
  );

  return jsonResponse({ data: finalWorkspace }, 201);
}
