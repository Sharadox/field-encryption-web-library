import type { Kysely } from "kysely";

/** The work {@link runColumnTransaction} runs, given the transaction to run it in. */
export type ColumnTransactionWork<Schema, Result> = (transaction: Kysely<Schema>) => Promise<Result>;
