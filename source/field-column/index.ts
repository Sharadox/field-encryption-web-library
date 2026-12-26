import { FieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";
import type { FieldColumn, FieldColumnParts } from "@sharadox/field-encryption-web-library/field-column/type";

const PART = /^[a-z][a-z0-9_]{0,62}$/;

/**
 * Checks a column's full name, `<schema>.<table>.<column>` (each part snake case, starting with a letter, at most 63
 * characters), and gives its parts. The name is what binds a ciphertext to its column, so it is checked everywhere a
 * value is encrypted, opened or indexed.
 *
 * @example
 * checkFieldColumn("account.email.address"); // { schema: "account", table: "email", column: "address" }
 */
export function checkFieldColumn(name: FieldColumn): FieldColumnParts {
  const parts = name.split(".");
  if (parts.length !== 3 || !parts.every((part) => PART.test(part)))
    throw new FieldEncryptionError(
      "column",
      "A column is named <schema>.<table>.<column>, each part in snake case (a-z, 0-9, _), starting with a letter, at most 63 characters",
    );
  const [schema, table, column] = parts as [string, string, string];
  return { schema, table, column };
}

/**
 * A column's full name from its parts, checked.
 *
 * @example
 * fieldColumn({ schema: "account", table: "email", column: "address" }); // "account.email.address"
 */
export function fieldColumn({ schema, table, column }: FieldColumnParts): FieldColumn {
  const name = `${schema}.${table}.${column}`;
  checkFieldColumn(name);
  return name;
}
