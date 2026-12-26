import {
  FIELD_NONCE_LENGTH,
  fieldAssociatedData,
  formatFieldCiphertext,
} from "@sharadox/field-encryption-web-library/field-ciphertext";
import type { EncryptFieldOptions } from "@sharadox/field-encryption-web-library/field-encrypt/type";
import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";

/**
 * Encrypts a value for its column under the keyring's current key: AES-256-GCM with the column's own data key
 * (HKDF-SHA-256 of the master key, info `sharadox-field/v1|<column>`), a random 96-bit nonce and the associated data
 * `sharadox-field/v1|<column>|<row or empty>`. Gives `fe1.<key identifier>.<nonce>.<ciphertext and tag>`.
 *
 * @example
 * const ciphertext = await encryptField(keyring, { column: "account.email.address", value: "ana@example.com" });
 */
export async function encryptField(
  keyring: FieldKeyring,
  { column, value, row }: EncryptFieldOptions,
): Promise<string> {
  const key = await keyring.encryptionKey(column);
  const nonce = crypto.getRandomValues(new Uint8Array(FIELD_NONCE_LENGTH));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: fieldAssociatedData(column, row) },
    key,
    new TextEncoder().encode(value),
  );
  return formatFieldCiphertext({ keyIdentifier: keyring.currentKeyIdentifier, nonce, sealed: new Uint8Array(sealed) });
}
