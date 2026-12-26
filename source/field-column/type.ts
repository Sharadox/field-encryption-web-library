/** A stored column, named by its three parts (each snake case, at most 63 characters, as Postgres allows). */
export interface FieldColumnParts {
  /** The database schema, for example `account`. */
  schema: string;
  /** The table, for example `email`. */
  table: string;
  /** The column, for example `address`. */
  column: string;
}

/** A column's full name, `<schema>.<table>.<column>`, for example `account.email.address`. */
export type FieldColumn = string;
