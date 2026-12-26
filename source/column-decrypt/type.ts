import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";

/** What {@link decryptColumn} decrypts, and how. */
export interface DecryptColumnOptions {
  /** The schema, for example `account`. */
  schema: string;
  /** The table; its rows need an `id uuid`. */
  table: string;
  /** The plain column's name, for example `address`: `<column>_ciphertext` is read. */
  column: string;
  /** The keys: any of them may have encrypted a value. */
  keyring: FieldKeyring;
  /** Whether the values were bound to their rows; false by default. */
  rowBound?: boolean;
  /** Rows per batch; 500 by default. */
  batchSize?: number;
  /** Run everything, then roll it all back, and report; false by default. */
  dryRun?: boolean;
}

/** What {@link decryptColumn} did: counts only, never a value. */
export interface ColumnDecryptReport {
  /** Rows in the table. */
  rows: number;
  /** Values decrypted (rows whose ciphertext was not null). */
  decrypted: number;
  /** Plain values read back and found equal to their ciphertext's. */
  verified: number;
  /** Rows whose ciphertext was null, left null. */
  nullRows: number;
  /** Indexes Postgres dropped with the ciphertext and index columns (the blind index's). */
  droppedIndexes: number;
  /** Whether everything was rolled back. */
  dryRun: boolean;
}
