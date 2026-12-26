import type { FieldColumn } from "@sharadox/field-encryption-web-library/field-column/type";

/** What {@link encryptField} encrypts. */
export interface EncryptFieldOptions {
  /** Where the value is stored, `<schema>.<table>.<column>`: the ciphertext opens only there. */
  column: FieldColumn;
  /** The value. */
  value: string;
  /** The row's id, when the value is bound to its row too (it must then be given to open it). */
  row?: string;
}
