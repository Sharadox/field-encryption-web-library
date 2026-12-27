import { sql, type Kysely, type RawBuilder } from "kysely";
import type {
  ReadRowBatchesOptions,
  ReadRowsOptions,
  TextRow,
  WriteRowsOptions,
} from "@sharadox/field-encryption-web-library/row-batch/type";

function selected(columns: readonly string[]): RawBuilder<unknown> {
  return sql.join([
    sql`id::text as id`,
    ...columns.map((column) => sql`${sql.ref(column)}::text as ${sql.id(column)}`),
  ]);
}

/**
 * Every row of a table, ordered by id, in batches (keyset paging on `id`), with the columns asked for as text.
 *
 * @example
 * for await (const rows of readRowBatches(transaction, { schema: "account", table: "email", columns: ["address"], batchSize: 500 }))
 *   for (const row of rows) console.log(row.id);
 */
export async function* readRowBatches<Schema>(
  database: Kysely<Schema>,
  { schema, table, columns, batchSize }: ReadRowBatchesOptions,
): AsyncGenerator<TextRow[]> {
  let last: string | undefined;
  for (;;) {
    const after = last === undefined ? sql`` : sql`where id > ${last}::uuid`;
    const { rows } = await sql<TextRow>`
      select ${selected(columns)} from ${sql.id(schema, table)} ${after} order by id limit ${batchSize}`.execute(
      database,
    );
    if (rows.length === 0) return;
    yield rows;
    if (rows.length < batchSize) return;
    last = (rows.at(-1) as TextRow).id;
  }
}

/**
 * The rows with these ids, ordered by id, with the columns asked for as text.
 *
 * @example
 * const rows = await readRows(transaction, { schema: "account", table: "email", columns: ["address"], ids });
 */
export async function readRows<Schema>(
  database: Kysely<Schema>,
  { schema, table, columns, ids }: ReadRowsOptions,
): Promise<TextRow[]> {
  const { rows } = await sql<TextRow>`
    select ${selected(columns)} from ${sql.id(schema, table)} where id = any(${[...ids]}::uuid[]) order by id`.execute(
    database,
  );
  return rows;
}

/**
 * Sets several columns of many rows in one statement (`update … from unnest(…)`), each value given as text.
 *
 * @example
 * await writeRows(transaction, { schema: "account", table: "email", ids, values: { address_ciphertext: ciphertexts } });
 */
export async function writeRows<Schema>(
  database: Kysely<Schema>,
  { schema, table, ids, values }: WriteRowsOptions,
): Promise<void> {
  if (ids.length === 0) return;
  const columns = Object.keys(values);
  const arrays = columns.map((column) => sql`${[...(values[column] as (string | null)[])]}::text[]`);
  await sql`
    update ${sql.id(schema, table)} as target
    set ${sql.join(columns.map((column) => sql`${sql.id(column)} = source.${sql.id(column)}`))}
    from unnest(${[...ids]}::uuid[], ${sql.join(arrays)}) as source(id, ${sql.join(columns.map((column) => sql.id(column)))})
    where target.id = source.id`.execute(database);
}
