/**
 * Idempotent database schema convergence and data seeding.
 *
 * Instead of migration history tracking, this service applies DDL that
 * uses `CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`,
 * and `INSERT ... ON CONFLICT ... DO UPDATE` to converge the database
 * to the desired state on every install/upgrade.
 *
 * @module services/installer/db-converge
 */

import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import type { StepResult } from "./types.js";
import type { LoadedBundle } from "./bundle.js";
import { getMigrationPaths } from "./bundle.js";

export interface DbConvergeOptions {
  /** Full PostgreSQL connection URL. */
  databaseUrl: string;
  /** Pod name to exec into (for kubectl exec approach). */
  namespace: string;
  /** Use local psql instead of kubectl exec. */
  localPsql: boolean;
  verbose: boolean;
}

/**
 * Converge the database schema and seed data.
 *
 * Applies all SQL files from the bundle's `migrations/` directory in order.
 * Each file must be idempotent (use IF NOT EXISTS, ON CONFLICT, etc.).
 *
 * @returns Step result for diagnostics.
 */
export async function convergeDatabase(
  bundle: LoadedBundle,
  options: DbConvergeOptions,
): Promise<StepResult> {
  const start = Date.now();
  const migrationPaths = getMigrationPaths(bundle);

  if (migrationPaths.length === 0) {
    return {
      step: "db-converge",
      ok: true,
      durationMs: Date.now() - start,
      message: "No migration files in bundle — skipping",
    };
  }

  const errors: string[] = [];

  for (const sqlPath of migrationPaths) {
    const fileName = sqlPath.split("/").pop();
    try {
      await applySqlFile(sqlPath, options);
      if (options.verbose) {
        console.log(`  Applied: ${fileName}`);
      }
    } catch (err) {
      const msg = `${fileName}: ${(err as Error).message}`;
      errors.push(msg);
      if (options.verbose) {
        console.error(`  Failed: ${msg}`);
      }
      // Continue with remaining files (best-effort)
    }
  }

  if (errors.length > 0) {
    return {
      step: "db-converge",
      ok: false,
      durationMs: Date.now() - start,
      error: `${errors.length} migration(s) failed:\n  ${errors.join("\n  ")}`,
      output: errors.join("\n"),
    };
  }

  return {
    step: "db-converge",
    ok: true,
    durationMs: Date.now() - start,
    message: `Applied ${migrationPaths.length} migration(s) successfully`,
  };
}

/**
 * Wait for PostgreSQL to be ready before converging.
 */
export async function waitForDatabase(
  namespace: string,
  timeout: number,
  verbose: boolean,
): Promise<StepResult> {
  const start = Date.now();

  try {
    execSync(
      `kubectl wait --for=condition=Ready pod -l app.kubernetes.io/name=postgres -n ${namespace} --timeout=${timeout}s`,
      { encoding: "utf-8", stdio: verbose ? "inherit" : "pipe", timeout: (timeout + 10) * 1000 },
    );
  } catch {
    // Fallback selector
    try {
      execSync(
        `kubectl wait --for=condition=Ready pod -l app=postgres -n ${namespace} --timeout=30s`,
        { encoding: "utf-8", stdio: verbose ? "inherit" : "pipe", timeout: 35_000 },
      );
    } catch (err) {
      return {
        step: "db-wait",
        ok: false,
        durationMs: Date.now() - start,
        error: `PostgreSQL pod not ready: ${(err as Error).message}`,
      };
    }
  }

  return {
    step: "db-wait",
    ok: true,
    durationMs: Date.now() - start,
    message: "PostgreSQL is ready",
  };
}

/**
 * Retrieve the auto-generated PostgreSQL password from the cluster secret.
 */
export function getPostgresPassword(namespace: string): string {
  try {
    return execSync(
      `kubectl get secret postgres-auth -n ${namespace} -o jsonpath='{.data.password}'`,
      { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
    ).trim();
  } catch {
    // Try base64 decoding
    try {
      const encoded = execSync(
        `kubectl get secret postgres-auth -n ${namespace} -o jsonpath='{.data.password}'`,
        { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
      ).trim();
      return Buffer.from(encoded, "base64").toString("utf-8");
    } catch {
      return "forge"; // fallback default
    }
  }
}

// ---------------------------------------------------------------------------
// Internal
// ---------------------------------------------------------------------------

async function applySqlFile(
  sqlPath: string,
  options: DbConvergeOptions,
): Promise<void> {
  const sql = readFileSync(sqlPath, "utf-8");

  if (options.localPsql) {
    applyViaLocalPsql(sql, options);
  } else {
    applyViaKubectl(sql, options);
  }
}

function applyViaLocalPsql(sql: string, options: DbConvergeOptions): void {
  execSync(`psql "${options.databaseUrl}"`, {
    input: sql,
    encoding: "utf-8",
    stdio: options.verbose ? "inherit" : "pipe",
    timeout: 60_000,
  });
}

function applyViaKubectl(sql: string, options: DbConvergeOptions): void {
  // Find the postgres pod
  const pod = execSync(
    `kubectl get pods -n ${options.namespace} -l app.kubernetes.io/name=postgres -o jsonpath='{.items[0].metadata.name}'`,
    { encoding: "utf-8", stdio: "pipe", timeout: 10_000 },
  ).trim();

  if (!pod) {
    throw new Error("No postgres pod found");
  }

  // Write SQL to a temporary file in the pod and execute it
  const escapedSql = sql.replace(/'/g, "'\\''");
  execSync(
    `kubectl exec -n ${options.namespace} ${pod} -- psql -U forge -d forge -c '${escapedSql}'`,
    {
      encoding: "utf-8",
      stdio: options.verbose ? "inherit" : "pipe",
      timeout: 60_000,
    },
  );
}
