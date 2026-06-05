/**
 * Database migration service for the Forge CLI.
 *
 * Manages SQL-based migrations stored in a configurable directory.
 * Uses a `schema_migrations` tracking table to record which migrations
 * have been applied and supports batch-atomic apply and rollback.
 *
 * @module services/migration
 */

import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MigrationRecord {
  id: number;
  name: string;
  applied_at: Date;
  batch: number;
}

export interface MigrationResult {
  applied: string[];
  errors: string[];
}

export interface RollbackResult {
  rolled_back: string[];
  errors: string[];
}

// ---------------------------------------------------------------------------
// MigrationService
// ---------------------------------------------------------------------------

export class MigrationService {
  private readonly pool: pg.Pool;
  private readonly migrationsDir: string;

  /**
   * @param databaseUrl - PostgreSQL connection string.
   */
  constructor(databaseUrl: string) {
    this.pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
    this.migrationsDir = process.env.MIGRATIONS_DIR ?? "./migrations";
  }

  // -----------------------------------------------------------------------
  // Schema management
  // -----------------------------------------------------------------------

  /**
   * Create the `schema_migrations` tracking table if it does not exist.
   */
  async ensureMigrationsTable(): Promise<void> {
    const sql = `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id         SERIAL PRIMARY KEY,
        name       TEXT NOT NULL UNIQUE,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        batch      INTEGER NOT NULL DEFAULT 1
      );
    `;
    await this.pool.query(sql);
  }

  // -----------------------------------------------------------------------
  // Migration file generation
  // -----------------------------------------------------------------------

  /**
   * Generate a pair of migration files (up + down) for the given name.
   *
   * Creates:
   *   `migrations/<timestamp>_<name>.sql`
   *   `migrations/<timestamp>_<name>_down.sql`
   *
   * @param name - Short descriptive name for the migration (e.g. "add_users_table").
   * @returns The file path of the generated up-migration.
   */
  async generateMigration(name: string): Promise<string> {
    const timestamp = new Date()
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "")
      .replace("T", "_")
      .slice(0, 15); // e.g. 20260525_143000

    const dir = this.migrationsDir;
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }

    const sanitised = name.replace(/[^a-zA-Z0-9_]/g, "_");
    const baseName = `${timestamp}_${sanitised}`;

    // Up file
    const upPath = join(dir, `${baseName}.sql`);
    const upContent = [
      `-- Migration: ${sanitised}`,
      `-- Applied at: ${new Date().toISOString()}`,
      `-- Description: ${name}`,
      ``,
      `-- Write your UP migration SQL here`,
      ``,
    ].join("\n");
    writeFileSync(upPath, upContent, "utf-8");

    // Down file
    const downPath = join(dir, `${baseName}_down.sql`);
    const downContent = [
      `-- Migration: ${sanitised} (rollback)`,
      `-- Applied at: ${new Date().toISOString()}`,
      ``,
      `-- Write your DOWN migration SQL here`,
      ``,
    ].join("\n");
    writeFileSync(downPath, downContent, "utf-8");

    return upPath;
  }

  // -----------------------------------------------------------------------
  // Query applied / pending
  // -----------------------------------------------------------------------

  /**
   * Return all migrations that have been recorded in the tracking table.
   */
  async getAppliedMigrations(): Promise<MigrationRecord[]> {
    const result = await this.pool.query<MigrationRecord>(
      "SELECT id, name, applied_at, batch FROM schema_migrations ORDER BY id ASC",
    );
    return result.rows;
  }

  /**
   * Return the base names of `.sql` files in the migrations directory that
   * have NOT yet been applied.
   *
   * Files ending in `_down.sql` are excluded from consideration.
   */
  async getPendingMigrations(): Promise<string[]> {
    const applied = await this.getAppliedMigrations();
    const appliedNames = new Set(applied.map((r) => r.name));

    const dir = this.migrationsDir;
    if (!existsSync(dir)) {
      return [];
    }

    const files = readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .filter((f) => !f.endsWith("_down.sql"))
      .sort();

    const pending: string[] = [];
    for (const file of files) {
      // The migration name is the filename without the .sql extension
      const name = file.slice(0, -4);
      if (!appliedNames.has(name)) {
        pending.push(name);
      }
    }

    return pending;
  }

  // -----------------------------------------------------------------------
  // Apply
  // -----------------------------------------------------------------------

  /**
   * Apply all pending migrations in order within a single transaction batch.
   *
   * Each migration's `.sql` file is read and executed.  If any migration
   * fails the entire batch is rolled back.  Successful migrations are
   * recorded in `schema_migrations` with a shared batch number.
   *
   * @returns Summary of applied migrations and any error messages.
   */
  async applyMigrations(): Promise<MigrationResult> {
    const result: MigrationResult = { applied: [], errors: [] };
    const pending = await this.getPendingMigrations();

    if (pending.length === 0) {
      return result;
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      // Determine next batch number
      const batchResult = await client.query<{ max: number | null }>(
        "SELECT COALESCE(MAX(batch), 0) + 1 AS max FROM schema_migrations",
      );
      const batch = batchResult.rows[0]!.max ?? 1;

      for (const name of pending) {
        try {
          const filePath = join(this.migrationsDir, `${name}.sql`);
          if (!existsSync(filePath)) {
            result.errors.push(`${name}: migration file not found`);
            continue;
          }

          const sql = readFileSync(filePath, "utf-8");
          await client.query(sql);

          await client.query(
            "INSERT INTO schema_migrations (name, batch) VALUES ($1, $2)",
            [name, batch],
          );

          result.applied.push(name);
        } catch (err) {
          result.errors.push(`${name}: ${(err as Error).message}`);
          break;
        }
      }

      if (result.errors.length > 0) {
        await client.query("ROLLBACK");
      } else {
        await client.query("COMMIT");
      }
    } finally {
      client.release();
    }

    return result;
  }

  // -----------------------------------------------------------------------
  // Rollback
  // -----------------------------------------------------------------------

  /**
   * Roll back the most recent batch of migrations.
   *
   * For each migration in the batch (in reverse order) the corresponding
   * `_down.sql` file is executed.  If any rollback fails the batch is
   * aborted but previous rollbacks in the batch are NOT reverted.
   *
   * @returns Summary of rolled-back migrations and any error messages.
   */
  async rollback(): Promise<RollbackResult> {
    const result: RollbackResult = { rolled_back: [], errors: [] };

    // Find the last batch number
    const batchResult = await this.pool.query<{ batch: number }>(
      "SELECT DISTINCT batch FROM schema_migrations ORDER BY batch DESC LIMIT 1",
    );

    if (batchResult.rows.length === 0) {
      return result; // nothing to roll back
    }

    const batch = batchResult.rows[0]!.batch;

    // Get migrations in this batch, ordered by id descending
    const migrations = await this.pool.query<MigrationRecord>(
      "SELECT id, name, applied_at, batch FROM schema_migrations WHERE batch = $1 ORDER BY id DESC",
      [batch],
    );

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      for (const record of migrations.rows) {
        try {
          const downFile = join(this.migrationsDir, `${record.name}_down.sql`);
          if (!existsSync(downFile)) {
            result.errors.push(`${record.name}: down migration file not found`);
            continue;
          }

          const sql = readFileSync(downFile, "utf-8");
          await client.query(sql);

          await client.query(
            "DELETE FROM schema_migrations WHERE id = $1",
            [record.id],
          );

          result.rolled_back.push(record.name);
        } catch (err) {
          result.errors.push(`${record.name}: ${(err as Error).message}`);
          break;
        }
      }

      if (result.errors.length > 0) {
        await client.query("ROLLBACK");
      } else {
        await client.query("COMMIT");
      }
    } finally {
      client.release();
    }

    return result;
  }

  /**
   * Close the underlying database pool.
   */
  async close(): Promise<void> {
    await this.pool.end();
  }
}
