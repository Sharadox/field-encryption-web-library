import { sql, type Kysely } from "kysely";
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
  ColumnDecryptReport,
  DecryptColumnOptions,
} from "@sharadox/field-encryption-web-library/column-decrypt/type";
import { decryptField } from "@sharadox/field-encryption-web-library/field-decrypt";
import { FieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";
import { readRowBatches, readRows, writeRows } from "@sharadox/field-encryption-web-library/row-batch";

/**
 * The exact reverse of `encryptColumn`, so an encryption can be undone by a later forward migration: in one
 * transaction (its own, or the one given), adds the plain `<column> text`, decrypts every row in batches by id,
 * reads every value back and compares it with its ciphertext's, sets NOT NULL where the ciphertext had it, then
 * drops `<column>_index` (when there) and `<column>_ciphertext`. Any value that doesn't open or read back rolls
 * everything back with a `verification` error. The plain column comes back as `text`, at the table's end, without
 * the indexes and checks it had before encryption: the migration that calls it adds them again. With `dryRun`,
 * everything runs, then rolls back. The report holds counts only.
 *
 * @example
 * const report = await decryptColumn(transaction, { schema: "account", table: "email", column: "address", keyring });
 */
export async function decryptColumn<Schema>(
  database: Kysely<Schema>,
  { schema, table, column, keyring, rowBound = false, batchSize = 500, dryRun = false }: DecryptColumnOptions,
): Promise<ColumnDecryptReport> {
  const { name, ciphertextColumn, indexColumn } = checkColumnMigration({ schema, table, column, batchSize });
  const target = sql.id(schema, table);
  return runColumnTransaction(database, dryRun, async (transaction) => {
    const encrypted = await readColumnInformation(transaction, { schema, table, column: ciphertextColumn });
    if (!encrypted) throw new FieldEncryptionError("migration", `${name} has no ${ciphertextColumn} to decrypt`);
    if (await readColumnInformation(transaction, { schema, table, column }))
      throw new FieldEncryptionError("migration", `${name} already exists`);
    await checkRowIdentifier(transaction, { schema, table });
    const indexed = (await readColumnInformation(transaction, { schema, table, column: indexColumn })) !== undefined;

    await sql`alter table ${target} add column ${sql.id(column)} text`.execute(transaction);
    const report: ColumnDecryptReport = { rows: 0, decrypted: 0, verified: 0, nullRows: 0, droppedIndexes: 0, dryRun };
    let mismatches = 0;
    const open = (id: string, ciphertext: string) =>
      decryptField(keyring, { column: name, ciphertext, row: rowBound ? id : undefined }).catch(() => undefined);
    for await (const rows of readRowBatches(transaction, { schema, table, columns: [ciphertextColumn], batchSize })) {
      const ids = rows.map((row) => row.id);
      const plain = await Promise.all(
        rows.map((row) => {
          const ciphertext = row[ciphertextColumn] as string | null;
          return ciphertext === null ? null : open(row.id, ciphertext);
        }),
      );
      if (plain.includes(undefined)) {
        mismatches += plain.filter((value) => value === undefined).length;
        continue;
      }
      await writeRows(transaction, { schema, table, ids, values: { [column]: plain as (string | null)[] } });
      for (const row of await readRows(transaction, { schema, table, columns: [ciphertextColumn, column], ids })) {
        const ciphertext = row[ciphertextColumn] as string | null;
        report.rows++;
        if (ciphertext === null) {
          report.nullRows++;
          if (row[column] !== null) mismatches++;
          continue;
        }
        report.decrypted++;
        if ((await open(row.id, ciphertext)) === row[column]) report.verified++;
        else mismatches++;
      }
    }
    if (mismatches > 0)
      throw new FieldEncryptionError(
        "verification",
        `${mismatches} values of ${name} did not open or read back exactly; nothing was changed`,
      );

    if (!encrypted.nullable)
      await sql`alter table ${target} alter column ${sql.id(column)} set not null`.execute(transaction);
    const dependents = await countColumnDependents(transaction, { schema, table, column: ciphertextColumn });
    report.droppedIndexes = dependents.indexes;
    if (indexed) {
      report.droppedIndexes += (
        await countColumnDependents(transaction, { schema, table, column: indexColumn })
      ).indexes;
      await sql`alter table ${target} drop column ${sql.id(indexColumn)}`.execute(transaction);
    }
    await sql`alter table ${target} drop column ${sql.id(ciphertextColumn)}`.execute(transaction);
    return report;
  });
}
