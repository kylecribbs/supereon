import { NextResponse } from "next/server";

let migrationsRun = false;
let migrationError: string | null = null;
let localClusterEnsured = false;

export async function GET() {
  // Run migrations on first health check (lazy initialization)
  if (!migrationsRun && !migrationError) {
    try {
      const { runMigrations } = await import("@/lib/db");
      await runMigrations();
      migrationsRun = true;
      console.log("[forge-ui] Database migrations completed via health check init");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[forge-ui] Migration failed:", msg);
      migrationError = msg;
      // Return 503 so K8s knows the pod isn't truly healthy yet
      return NextResponse.json(
        { status: "degraded", error: msg, timestamp: new Date().toISOString() },
        { status: 503 },
      );
    }
  }

  // If migrations previously failed, keep returning 503
  if (migrationError) {
    return NextResponse.json(
      { status: "degraded", error: migrationError, timestamp: new Date().toISOString() },
      { status: 503 },
    );
  }

  // Ensure local cluster is auto-registered (OOTB setup)
  if (!localClusterEnsured && migrationsRun) {
    localClusterEnsured = true; // Set immediately to avoid retries on failure
    try {
      const { ensureLocalCluster } = await import("@/lib/cluster-registry");
      await ensureLocalCluster();
      console.log("[forge-ui] Local cluster auto-registration completed");
    } catch (err) {
      console.warn("[forge-ui] Local cluster auto-registration failed:", err);
      // Non-fatal — admin can register clusters manually
    }
  }

  return NextResponse.json({ status: "ok", timestamp: new Date().toISOString() });
}
