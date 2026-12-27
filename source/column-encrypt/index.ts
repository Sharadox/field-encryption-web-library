import { sql, type Kysely } from "kysely";
import { blindIndex } from "@sharadox/field-encryption-web-library/blind-index";
import {
  countColumnDependents,
  readColumnInformation,
} from "@sharadox/field-encryption-web-library/column-information";
import {
  checkColumnMigration,
  checkRowIdentifier,
} from "@sharadox/field-encryption-web-library/column-migration-check";
import { runColumnTransaction } from "@sharadox/field-encryption-web-library/column-transaction";
import type {
  ColumnEncryptReport,
  EncryptColumnOptions,
} from "@sharadox/field-encryption-web-library/column-encrypt/type";
import { decryptField } from "@sharadox/field-encryption-web-library/field-decrypt";
import { encryptField } from "@sharadox/field-encryption-web-library/field-encrypt";
import { FieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";
import { readRowBatches, readRows, writeRows } from "@sharadox/field-encryption-web-library/row-batch";

const PLAIN_TYPES: readonly string[] = ["text", "character varying"];

/**
 * Encrypts a plain column in place, in one transaction (its own, or the one given): adds `<column>_ciphertext text`
 * (and `<column>_index text` with an index), encrypts every row in batches by id, opens every value again and
 * compares it with the original (and its blind index), sets NOT NULL where the column had it, adds the (unique)
 * index on `<column>_index`, then drops the plain column (and with it its indexes and checks). Any mismatch, or a
 * unique index over repeated values, rolls everything back with a `verification` error; a column it can't take is a
 * `migration` error. With `dryRun`, everything runs, then rolls back. The report holds counts only.
 *
 * Every updated row fires the table's triggers (the audit trigger records the migration as a system job's update).
 *
 * @example
 * const report = await encryptColumn(transaction, {
 *   schema: "account", table: "email", column: "address", keyring,
 *   index: { unique: true, normalize: "lowercase" },
 * });
 */
export async function encryptColumn<Schema>(
  database: Kysely<Schema>,
  { schema, table, column, keyring, index, rowBound = false, batchSize = 500, dryRun = false }: EncryptColumnOptions,
): Promise<ColumnEncryptReport> {
  const { name, ciphertextColumn, indexColumn, uniqueIndexName, lookupIndexName } = checkColumnMigration({
    schema,
    table,
    column,
    batchSize,
  });
  const target = sql.id(schema, table);
  return runColumnTransaction(database, dryRun, async (transaction) => {
    const original = await readColumnInformation(transaction, { schema, table, column });
    if (!original) throw new FieldEncryptionError("migration", `${name} does not exist`);
    if (!PLAIN_TYPES.includes(original.dataType))
      throw new FieldEncryptionError("migration", `${name} is ${original.dataType}; only text columns are encrypted`);
    await checkRowIdentifier(transaction, { schema, table });
    for (const added of index ? [ciphertextColumn, indexColumn] : [ciphertextColumn])
      if (await readColumnInformation(transaction, { schema, table, column: added }))
        throw new FieldEncryptionError("migration", `${schema}.${table}.${added} already exists`);

    await sql`alter table ${target} add column ${sql.id(ciphertextColumn)} text`.execute(transaction);
    if (index) await sql`alter table ${target} add column ${sql.id(indexColumn)} text`.execute(transaction);

    const report: ColumnEncryptReport = {
      rows: 0,
      encrypted: 0,
      verified: 0,
      nullRows: 0,
      indexCollisions: 0,
      droppedIndexes: 0,
      droppedConstraints: 0,
      dryRun,
    };
    let mismatches = 0;
    const indexOf = (value: string) => blindIndex(keyring, { column: name, value, normalize: index?.normalize });
    for await (const rows of readRowBatches(transaction, { schema, table, columns: [column], batchSize })) {
      const ids = rows.map((row) => row.id);
      const plain = rows.map((row) => row[column] as string | null);
      const ciphertexts = await Promise.all(
        rows.map(({ id }, position) => {
          const value = plain[position] as string | null;
          return value === null ? null : encryptField(keyring, { column: name, value, row: rowBound ? id : undefined });
        }),
      );
      const indexes = index ? await Promise.all(plain.map((value) => (value === null ? null : indexOf(value)))) : [];
      await writeRows(transaction, {
        schema,
        table,
        ids,
        values: index
          ? { [ciphertextColumn]: ciphertexts, [indexColumn]: indexes }
          : { [ciphertextColumn]: ciphertexts },
      });
      const columns = index ? [column, ciphertextColumn, indexColumn] : [column, ciphertextColumn];
      for (const row of await readRows(transaction, { schema, table, columns, ids })) {
        const value = row[column] as string | null;
        const ciphertext = row[ciphertextColumn] as string | null;
        report.rows++;
        if (value === null) {
          report.nullRows++;
          if (ciphertext !== null || (index && row[indexColumn] !== null)) mismatches++;
          continue;
        }
        report.encrypted++;
        const opened =
          ciphertext === null
            ? undefined
            : await decryptField(keyring, { column: name, ciphertext, row: rowBound ? row.id : undefined }).catch(
                () => undefined,
              );
        if (opened === value && (!index || row[indexColumn] === (await indexOf(value)))) report.verified++;
        else mismatches++;
      }
    }
    if (mismatches > 0)
      throw new FieldEncryptionError(
        "verification",
        `${mismatches} of ${report.rows} values of ${name} did not read back exactly; nothing was changed`,
      );

    if (index) {
      const { rows } = await sql<{ collisions: number }>`
        select coalesce(sum(shared - 1), 0)::integer as collisions from (
          select count(*) as shared from ${target} where ${sql.ref(indexColumn)} is not null
          group by ${sql.ref(indexColumn)} having count(*) > 1
        ) as repeated`.execute(transaction);
      report.indexCollisions = (rows[0] as { collisions: number }).collisions;
      if (index.unique && report.indexCollisions > 0)
        throw new FieldEncryptionError(
          "verification",
          `${report.indexCollisions} rows of ${name} repeat another row's value, so a unique index can't be added; nothing was changed`,
        );
    }
    if (!original.nullable) {
      await sql`alter table ${target} alter column ${sql.id(ciphertextColumn)} set not null`.execute(transaction);
      if (index) await sql`alter table ${target} alter column ${sql.id(indexColumn)} set not null`.execute(transaction);
    }
    if (index)
      await sql`create ${index.unique ? sql`unique index` : sql`index`} ${sql.id(index.unique ? uniqueIndexName : lookupIndexName)}
        on ${target} (${sql.id(indexColumn)})`.execute(transaction);
    const dependents = await countColumnDependents(transaction, { schema, table, column });
    report.droppedIndexes = dependents.indexes;
    report.droppedConstraints = dependents.constraints;
    await sql`alter table ${target} drop column ${sql.id(column)}`.execute(transaction);
    return report;
  });
}
