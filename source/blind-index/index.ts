import { encodeBase64Url } from "@sharadox/field-encryption-web-library/base-64-url";
import type { BlindIndexOptions, IndexNormalize } from "@sharadox/field-encryption-web-library/blind-index/type";
import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";

/**
 * A value as a blind index compares it: `lowercase` trims, lowercases and composes it (NFC); `exact` keeps it.
 *
 * @example
 * normalizeIndexValue("  Ana@Example.com ", "lowercase"); // "ana@example.com"
 */
export function normalizeIndexValue(value: string, normalize: IndexNormalize): string {
  return normalize === "lowercase" ? value.trim().toLowerCase().normalize("NFC") : value;
}

/**
 * A blind index of a value: HMAC-SHA-256 of the normalized value under the column's own index key (HKDF-SHA-256 of
 * the keyring's index key, info `sharadox-field-index/v1|<column>`), as base64url (43 characters). Equal values give
 * equal indexes, so a unique index on it keeps a column unique and a lookup asks by it; nothing else about the value
 * is learned. The index key is not versioned: master key rotation leaves indexes as they are.
 *
 * @example
 * const index = await blindIndex(keyring, { column: "account.email.address", value: email, normalize: "lowercase" });
 * await database.selectFrom("email").where("address_index", "=", index).selectAll().executeTakeFirst();
 */
export async function blindIndex(
  keyring: FieldKeyring,
  { column, value, normalize = "exact" }: BlindIndexOptions,
): Promise<string> {
  const key = await keyring.indexKey(column);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(normalizeIndexValue(value, normalize)));
  return encodeBase64Url(new Uint8Array(mac));
}
