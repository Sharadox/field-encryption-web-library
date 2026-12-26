import type { Kysely } from "kysely";
import { readColumnInformation } from "@sharadox/field-encryption-web-library/column-information";
import {
  checkColumnMigration,
  checkRowIdentifier,
} from "@sharadox/field-encryption-web-library/column-migration-check";
import { runColumnTransaction } from "@sharadox/field-encryption-web-library/column-transaction";
import type {
  ColumnRotateReport,
  RotateColumnOptions,
} from "@sharadox/field-encryption-web-library/column-rotate/type";
import { parseFieldCiphertext } from "@sharadox/field-encryption-web-library/field-ciphertext";
import { decryptField } from "@sharadox/field-encryption-web-library/field-decrypt";
import { FieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";
import { encryptField } from "@sharadox/field-encryption-web-library/field-encrypt";
import { readRowBatches, readRows, writeRows } from "@sharadox/field-encryption-web-library/row-batch";

/**
 * Re-encrypts every value of `<column>_ciphertext` under the keyring's current key, in one transaction (its own, or
 * the one given), in batches by id: values already under it stay exactly as they are; each rewritten value is read
 * back, must be under the current key and open to what it held before. Any value that doesn't open or read back
 * rolls everything back with a `verification` error. Blind indexes are left as they are (the index key is not
 * rotated here). With `dryRun`, everything runs, then rolls back. Once it has run, the old key can leave the keyring.
 *
 * @example
 * // FIELD_ENCRYPTION_KEYS now lists the new key first, the old one after it.
 * const report = await rotateColumn(transaction, { schema: "account", table: "email", column: "address", keyring });
 */
export async function rotateColumn<Schema>(
  database: Kysely<Schema>,
  { schema, table, column, keyring, rowBound = false, batchSize = 500, dryRun = false }: RotateColumnOptions,
): Promise<ColumnRotateReport> {
  const { name, ciphertextColumn } = checkColumnMigration({ schema, table, column, batchSize });
  return runColumnTransaction(database, dryRun, async (transaction) => {
    if (!(await readColumnInformation(transaction, { schema, table, column: ciphertextColumn })))
      throw new FieldEncryptionError("migration", `${name} has no ${ciphertextColumn} to rotate`);
    await checkRowIdentifier(transaction, { schema, table });
    const report: ColumnRotateReport = { rows: 0, rotated: 0, alreadyCurrent: 0, verified: 0, nullRows: 0, dryRun };
    let mismatches = 0;
    const current = keyring.currentKeyIdentifier;
    const bound = (id: string) => (rowBound ? id : undefined);
    /** The value of a ciphertext under the current key, or undefined when it isn't one or doesn't open. */
    const openCurrent = async (id: string, ciphertext: string | null) => {
      try {
        if (ciphertext === null || parseFieldCiphertext(ciphertext).keyIdentifier !== current) return undefined;
        return await decryptField(keyring, { column: name, ciphertext, row: bound(id) });
      } catch {
        return undefined;
      }
    };
    for await (const rows of readRowBatches(transaction, { schema, table, columns: [ciphertextColumn], batchSize })) {
      const changed = new Map<string, { value: string; ciphertext: string }>();
      for (const { id, [ciphertextColumn]: stored } of rows) {
        const ciphertext = stored as string | null;
        report.rows++;
        if (ciphertext === null) {
          report.nullRows++;
          continue;
        }
        try {
          const value = await decryptField(keyring, { column: name, ciphertext, row: bound(id) });
          if (parseFieldCiphertext(ciphertext).keyIdentifier === current) {
            report.alreadyCurrent++;
            report.verified++;
          } else
            changed.set(id, {
              value,
              ciphertext: await encryptField(keyring, { column: name, value, row: bound(id) }),
            });
        } catch {
          mismatches++;
        }
      }
      const ids = [...changed.keys()];
      const ciphertexts = [...changed.values()].map((row) => row.ciphertext);
      await writeRows(transaction, { schema, table, ids, values: { [ciphertextColumn]: ciphertexts } });
      for (const row of await readRows(transaction, { schema, table, columns: [ciphertextColumn], ids })) {
        report.rotated++;
        if ((await openCurrent(row.id, row[ciphertextColumn] as string | null)) === changed.get(row.id)?.value)
          report.verified++;
        else mismatches++;
      }
    }
    if (mismatches > 0)
      throw new FieldEncryptionError(
        "verification",
        `${mismatches} values of ${name} did not open or read back under the current key; nothing was changed`,
      );
    return report;
  });
}
