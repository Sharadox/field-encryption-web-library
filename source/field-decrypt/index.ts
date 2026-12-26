import { fieldAssociatedData, parseFieldCiphertext } from "@sharadox/field-encryption-web-library/field-ciphertext";
import { checkFieldColumn } from "@sharadox/field-encryption-web-library/field-column";
import type { DecryptFieldOptions } from "@sharadox/field-encryption-web-library/field-decrypt/type";
import { FieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";
import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";

/**
 * Opens a field ciphertext of its column (and row, when it was bound to one) with whichever key of the keyring it
 * names. Refuses, with a {@link FieldEncryptionError} that never holds a value: a malformed column (`column`),
 * something that is not a field ciphertext (`format`), an unknown format version (`version`), a key the keyring
 * lacks (`key-identifier`), and a wrong key, column or row or any changed byte (`authentication`).
 *
 * @example
 * const email = await decryptField(keyring, { column: "account.email.address", ciphertext: row.address_ciphertext });
 */
export async function decryptField(
  keyring: FieldKeyring,
  { column, ciphertext, row }: DecryptFieldOptions,
): Promise<string> {
  checkFieldColumn(column);
  const { keyIdentifier, nonce, sealed } = parseFieldCiphertext(ciphertext);
  const key = await keyring.encryptionKey(column, keyIdentifier);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: new Uint8Array(nonce), additionalData: fieldAssociatedData(column, row) },
      key,
      new Uint8Array(sealed),
    );
  } catch {
    throw new FieldEncryptionError(
      "authentication",
      `A value of ${column} could not be opened: a wrong key, column or row, or a changed ciphertext`,
    );
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(plain);
}
