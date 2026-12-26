import type { DeriveBytesOptions } from "@sharadox/field-encryption-web-library/key-derive/type";

/** A copy in an ArrayBuffer of its own, as WebCrypto's types ask for. */
function own(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return new Uint8Array(bytes);
}

/**
 * HKDF-SHA-256 (RFC 5869) through WebCrypto: `length` bytes derived from `material` for the purpose `info`. Every
 * column's data key and index key is derived with it.
 *
 * @example
 * const columnKey = await deriveBytes(masterKey, { info: "sharadox-field/v1|account.email.address", length: 32 });
 */
export async function deriveBytes(
  material: Uint8Array,
  { salt = new Uint8Array(), info, length }: DeriveBytesOptions,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", own(material), "HKDF", false, ["deriveBits"]);
  const infoBytes = typeof info === "string" ? new TextEncoder().encode(info) : own(info);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: own(salt), info: infoBytes },
    key,
    length * 8,
  );
  return new Uint8Array(bits);
}

/**
 * An AES-256-GCM key from 32 bytes, for encrypting and decrypting only, which can't be read back.
 *
 * @example
 * const key = await importEncryptionKey(await deriveBytes(masterKey, { info, length: 32 }));
 */
export function importEncryptionKey(bytes: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", own(bytes), { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/**
 * An HMAC-SHA-256 key, for signing (computing blind indexes) only, which can't be read back.
 *
 * @example
 * const key = await importIndexKey(await deriveBytes(indexKey, { info, length: 32 }));
 * const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("ana@example.com"));
 */
export function importIndexKey(bytes: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", own(bytes), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}
