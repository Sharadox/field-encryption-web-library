import { readColumnInformation } from "@sharadox/field-encryption-web-library/column-information";
import type {
  ColumnMigrationCheckOptions,
  ColumnMigrationNames,
  RowIdentifierOptions,
} from "@sharadox/field-encryption-web-library/column-migration-check/type";
import { fieldColumn } from "@sharadox/field-encryption-web-library/field-column";
import { FieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";
import type { Kysely } from "kysely";

const NAME_LENGTH = 63;

/**
 * Checks a column migration's options before it starts (snake-case names, a positive whole batch size, every name it
 * adds within Postgres's 63 characters) and gives the names it works with.
 *
 * @example
 * const { ciphertextColumn, indexColumn } = checkColumnMigration({ schema: "account", table: "email", column: "address", batchSize: 500 });
 */
export function checkColumnMigration({
  schema,
  table,
  column,
  batchSize,
}: ColumnMigrationCheckOptions): ColumnMigrationNames {
  const name = fieldColumn({ schema, table, column });
  const ciphertextColumn = `${column}_ciphertext`;
  fieldColumn({ schema, table, column: ciphertextColumn });
  const uniqueIndexName = `${table}_${column}_index_unique`;
  if (uniqueIndexName.length > NAME_LENGTH)
    throw new FieldEncryptionError("migration", `The index names of ${name} would be longer than 63 characters`);
  if (!Number.isInteger(batchSize) || batchSize < 1)
    throw new FieldEncryptionError("migration", "The batch size is a positive whole number");
  return {
    name,
    ciphertextColumn,
    indexColumn: `${column}_index`,
    uniqueIndexName,
    lookupIndexName: `${table}_${column}_index_lookup`,
  };
}

/**
 * Checks that the table's rows each have an `id uuid` (the Sharadox rule), which migrations page by and, for values
 * bound to their row, bind to.
 *
 * @example
 * await checkRowIdentifier(transaction, { schema: "account", table: "email" });
 */
export async function checkRowIdentifier<Schema>(
  database: Kysely<Schema>,
  { schema, table }: RowIdentifierOptions,
): Promise<void> {
  const identifier = await readColumnInformation(database, { schema, table, column: "id" });
  if (identifier?.dataType !== "uuid")
    throw new FieldEncryptionError("migration", `The rows of ${schema}.${table} need an id uuid column to be migrated`);
}
