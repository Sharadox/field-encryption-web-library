import type { IndexNormalize } from "@sharadox/field-encryption-web-library/blind-index/type";
import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";

/** What {@link encryptColumn} encrypts, and how. */
export interface EncryptColumnOptions {
  /** The schema, for example `account`. */
  schema: string;
  /** The table, for example `email`; its rows need an `id uuid`. */
  table: string;
  /** The plain column (`text` or `character varying`), for example `address`. */
  column: string;
  /** The keys: values are encrypted under the current one. */
  keyring: FieldKeyring;
  /** A blind index to keep lookups (and uniqueness, when `unique`) on `<column>_index`; none when left out. */
  index?: { unique: boolean; normalize: IndexNormalize };
  /** Whether each value is bound to its row too (associated data with the row's id); false by default. */
  rowBound?: boolean;
  /** Rows per batch; 500 by default. */
  batchSize?: number;
  /** Run everything, then roll it all back, and report; false by default. */
  dryRun?: boolean;
}

/** What {@link encryptColumn} did: counts only, never a value. */
export interface ColumnEncryptReport {
  /** Rows in the table. */
  rows: number;
  /** Values encrypted (rows whose value was not null). */
  encrypted: number;
  /** Encrypted values opened again and found equal to the original (and their blind index recomputed equal). */
  verified: number;
  /** Rows whose value was null, left null. */
  nullRows: number;
  /** Rows whose blind index equals an earlier row's (always 0 with a unique index, which refuses them). */
  indexCollisions: number;
  /** Indexes Postgres dropped with the plain column (a unique lower() index, for example). */
  droppedIndexes: number;
  /** Constraints Postgres dropped with the plain column (checks, unique keys; not its NOT NULL, which is kept). */
  droppedConstraints: number;
  /** Whether everything was rolled back. */
  dryRun: boolean;
}
