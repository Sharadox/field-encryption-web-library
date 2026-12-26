import type { DecryptColumnOptions } from "@sharadox/field-encryption-web-library/column-decrypt/type";

/** What {@link rotateColumn} rotates, and how: the same options as decrypting it. */
export type RotateColumnOptions = DecryptColumnOptions;

/** What {@link rotateColumn} did: counts only, never a value. */
export interface ColumnRotateReport {
  /** Rows in the table. */
  rows: number;
  /** Values re-encrypted under the current key. */
  rotated: number;
  /** Values already under the current key, left exactly as they were. */
  alreadyCurrent: number;
  /** Values read back under the current key and found equal to what they held before. */
  verified: number;
  /** Rows whose ciphertext was null. */
  nullRows: number;
  /** Whether everything was rolled back. */
  dryRun: boolean;
}
