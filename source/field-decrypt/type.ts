import type { FieldColumn } from "@sharadox/field-encryption-web-library/field-column/type";

/** What {@link decryptField} opens. */
export interface DecryptFieldOptions {
  /** The column the value was encrypted for. */
  column: FieldColumn;
  /** The field ciphertext. */
  ciphertext: string;
  /** The row's id, when the value was bound to its row. */
  row?: string;
}
