import type { FieldColumnParts } from "@sharadox/field-encryption-web-library/field-column/type";

/** A column's type and nullability, as information_schema gives them. */
export interface ColumnInformation {
  /** information_schema's `data_type`: `text`, `character varying`, `uuid`… */
  dataType: string;
  /** Whether the column accepts null. */
  nullable: boolean;
}

/** How many indexes and constraints (not NOT NULL) depend on a column: Postgres drops them with it. */
export interface ColumnDependents {
  indexes: number;
  constraints: number;
}

/** The column to look at. */
export type ColumnInformationOptions = FieldColumnParts;
