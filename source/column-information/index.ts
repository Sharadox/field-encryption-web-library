import { sql, type Kysely } from "kysely";
import type {
  ColumnDependents,
  ColumnInformation,
  ColumnInformationOptions,
} from "@sharadox/field-encryption-web-library/column-information/type";

/**
 * A column's type and whether it accepts null, or undefined when the schema, table or column doesn't exist.
 *
 * @example
 * await readColumnInformation(database, { schema: "account", table: "email", column: "address" });
 * // { dataType: "text", nullable: false }
 */
export async function readColumnInformation<Schema>(
  database: Kysely<Schema>,
  { schema, table, column }: ColumnInformationOptions,
): Promise<ColumnInformation | undefined> {
  const { rows } = await sql<{ data_type: string; is_nullable: string }>`
    select data_type, is_nullable from information_schema.columns
    where table_schema = ${schema} and table_name = ${table} and column_name = ${column}`.execute(database);
  const [row] = rows;
  return row && { dataType: row.data_type, nullable: row.is_nullable === "YES" };
}

/**
 * How many indexes and constraints (checks, unique keys; not its NOT NULL, which Postgres 18 also keeps as a
 * constraint) depend on a column, from `pg_depend`: Postgres drops them with the column, so a column migration
 * reports them.
 *
 * @example
 * await countColumnDependents(database, { schema: "account", table: "email", column: "address" });
 * // { indexes: 1, constraints: 1 }
 */
export async function countColumnDependents<Schema>(
  database: Kysely<Schema>,
  { schema, table, column }: ColumnInformationOptions,
): Promise<ColumnDependents> {
  const { rows } = await sql<ColumnDependents>`
    select
      count(distinct dependent.objid) filter (
        where dependent.classid = 'pg_class'::regclass
          and exists (select from pg_class index where index.oid = dependent.objid and index.relkind = 'i')
      )::integer as indexes,
      count(distinct dependent.objid) filter (
        where dependent.classid = 'pg_constraint'::regclass
          and exists (
            select from pg_constraint dependent_constraint
            where dependent_constraint.oid = dependent.objid and dependent_constraint.contype <> 'n'
          )
      )::integer as constraints
    from pg_depend dependent
    join pg_attribute attribute on attribute.attrelid = dependent.refobjid and attribute.attnum = dependent.refobjsubid
    where dependent.refclassid = 'pg_class'::regclass
      and dependent.refobjid = to_regclass(quote_ident(${schema}) || '.' || quote_ident(${table}))
      and attribute.attname = ${column}`.execute(database);
  return rows[0] as ColumnDependents;
}
