import type { FieldColumnParts } from "@sharadox/field-encryption-web-library/field-column/type";

/** What {@link checkColumnMigration} checks. */
export interface ColumnMigrationCheckOptions extends FieldColumnParts {
  /** Rows per batch: a positive whole number. */
  batchSize: number;
}

/** The names a column migration works with. */
export interface ColumnMigrationNames {
  /** `<schema>.<table>.<column>`: what the values are bound to. */
  name: string;
  /** `<column>_ciphertext`. */
  ciphertextColumn: string;
  /** `<column>_index`. */
  indexColumn: string;
  /** `<table>_<column>_index_unique`: the unique index on the blind index. */
  uniqueIndexName: string;
  /** `<table>_<column>_index_lookup`: the plain index on the blind index. */
  lookupIndexName: string;
}

/** The table a migration works on. */
export interface RowIdentifierOptions {
  schema: string;
  table: string;
}
