/**
 * Column encryption migration generator.
 *
 * Produces SQL migrations that use `pgp_sym_encrypt` to encrypt a column
 * in-place, storing the ciphertext in a new `BYTEA` column alongside the
 * original plain-text column.
 *
 * @module services/encryption
 */

import pg from "pg";

export class EncryptionService {
  private readonly pool: pg.Pool;

  /**
   * @param databaseUrl - PostgreSQL connection string.
   */
  constructor(databaseUrl: string) {
    this.pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  }

  /**
   * Generate the UP and DOWN SQL for encrypting a table column using
   * `pgp_sym_encrypt`.
   *
   * UP:
   *   1. Add `<col>_encrypted BYTEA`
   *   2. Populate it via `pgp_sym_encrypt(<col>::text, current_setting(...))`
   *   3. Optionally comment about dropping the original column
   *
   * DOWN:
   *   1. `ALTER TABLE DROP COLUMN <col>_encrypted`
   *
   * @param table  - The database table name.
   * @param column - The column name to encrypt.
   * @param keyRef - Optional `current_setting(...)` key (defaults to
   *                 `"app.encryption_key"`).
   * @returns A tuple of `[upSql, downSql]`.
   */
  async generateEncryptColumnMigration(
    table: string,
    column: string,
    keyRef?: string,
  ): Promise<[string, string]> {
    const key = keyRef ?? "app.encryption_key";
    const encryptedColumn = `${column}_encrypted`;

    const upSql = [
      `-- Encrypt column "${table}"."${column}" using pgp_sym_encrypt`,
      `-- Generated: ${new Date().toISOString()}`,
      ``,
      `ALTER TABLE "${table}" ADD COLUMN "${encryptedColumn}" BYTEA;`,
      ``,
      `UPDATE "${table}"`,
      `  SET "${encryptedColumn}" = pgp_sym_encrypt("${column}"::text, current_setting('${key}'));`,
      ``,
      `-- After verifying the encrypted column is populated, you may drop the original:`,
      `-- ALTER TABLE "${table}" DROP COLUMN "${column}";`,
      ``,
    ].join("\n");

    const downSql = [
      `-- Rollback encryption for "${table}"."${column}"`,
      `-- Generated: ${new Date().toISOString()}`,
      ``,
      `ALTER TABLE "${table}" DROP COLUMN IF EXISTS "${encryptedColumn}";`,
      ``,
    ].join("\n");

    return [upSql, downSql];
  }

  /**
   * Close the underlying database pool.
   */
  async close(): Promise<void> {
    await this.pool.end();
  }
}
