import { sql, type Kysely } from "kysely";
import type { ColumnTransactionWork } from "@sharadox/field-encryption-web-library/column-transaction/type";

/** Thrown inside a dry run's own transaction to roll it back, carrying the work's result out. */
class DryRunRollback<Result> extends Error {
  readonly result: Result;
  constructor(result: Result) {
    super("Dry run: rolled back");
    this.result = result;
  }
}

const SAVEPOINT = sql.id("field_encryption_dry_run");

/**
 * Runs a column migration's work in one transaction: its own (committed, or rolled back on a dry run) or, when given
 * one, the caller's (a dry run then rolls back to a savepoint, leaving the rest of the caller's transaction as it
 * was). The work's result comes back either way; a failure rolls back what the work did and is thrown again.
 * Deferred constraints are made immediate for the rest of the transaction first (`set constraints all immediate`):
 * Postgres refuses to alter a table with pending deferred trigger events, and the checks still run, row by row.
 *
 * @example
 * const report = await runColumnTransaction(database, dryRun, async (transaction) => {
 *   // … alter and fill the table …
 *   return { rows };
 * });
 */
export async function runColumnTransaction<Schema, Result>(
  database: Kysely<Schema>,
  dryRun: boolean,
  given: ColumnTransactionWork<Schema, Result>,
): Promise<Result> {
  const work: ColumnTransactionWork<Schema, Result> = async (transaction) => {
    await sql`set constraints all immediate`.execute(transaction);
    return given(transaction);
  };
  if (database.isTransaction) {
    if (!dryRun) return work(database);
    await sql`savepoint ${SAVEPOINT}`.execute(database);
    try {
      return await work(database);
    } finally {
      await sql`rollback to savepoint ${SAVEPOINT}`.execute(database);
      await sql`release savepoint ${SAVEPOINT}`.execute(database);
    }
  }
  try {
    return await database.transaction().execute(async (transaction) => {
      const result = await work(transaction);
      if (dryRun) throw new DryRunRollback(result);
      return result;
    });
  } catch (error) {
    if (error instanceof DryRunRollback) return error.result as Result;
    throw error;
  }
}
