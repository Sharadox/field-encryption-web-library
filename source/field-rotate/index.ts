import { decryptField } from "@sharadox/field-encryption-web-library/field-decrypt";
import { encryptField } from "@sharadox/field-encryption-web-library/field-encrypt";
import { parseFieldCiphertext } from "@sharadox/field-encryption-web-library/field-ciphertext";
import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import type { RotateFieldOptions } from "@sharadox/field-encryption-web-library/field-rotate/type";

/**
 * A ciphertext under the keyring's current key. It is opened first (so a value that does not belong to this column
 * and row is never carried over), then given back as the same string when it already is under the current key, or
 * encrypted again (same column and row, a new nonce). Anything that does not open is refused as
 * {@link decryptField} refuses it.
 *
 * @example
 * const current = await rotateField(keyring, { column: "account.account.name", ciphertext: row.name_ciphertext });
 */
export async function rotateField(
  keyring: FieldKeyring,
  { column, ciphertext, row }: RotateFieldOptions,
): Promise<string> {
  const value = await decryptField(keyring, { column, ciphertext, row });
  if (parseFieldCiphertext(ciphertext).keyIdentifier === keyring.currentKeyIdentifier) return ciphertext;
  return encryptField(keyring, { column, value, row });
}
