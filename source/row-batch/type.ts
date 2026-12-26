/** A row as text: its id and the columns asked for (null where the value is null). */
export type TextRow = { id: string } & Record<string, string | null>;

/** The table to read or write: every row has an `id uuid`. */
export interface RowTable {
  schema: string;
  table: string;
}

/** What {@link readRowBatches} reads. */
export interface ReadRowBatchesOptions extends RowTable {
  /** The columns, read as text. */
  columns: readonly string[];
  /** Rows per batch. */
  batchSize: number;
}

/** What {@link readRows} reads. */
export interface ReadRowsOptions extends RowTable {
  /** The columns, read as text. */
  columns: readonly string[];
  /** The rows' ids. */
  ids: readonly string[];
}

/** What {@link writeRows} writes. */
export interface WriteRowsOptions extends RowTable {
  /** The rows' ids. */
  ids: readonly string[];
  /** Per column, the new values in the order of `ids`. */
  values: Readonly<Record<string, readonly (string | null)[]>>;
}
