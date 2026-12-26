import { decodeBase64Url, encodeBase64Url } from "@sharadox/field-encryption-web-library/base-64-url";
import { FieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";
import type { FieldCiphertextParts } from "@sharadox/field-encryption-web-library/field-ciphertext/type";
import type { FieldColumn } from "@sharadox/field-encryption-web-library/field-column/type";

/** The format version every ciphertext of this library starts with. */
export const FIELD_CIPHERTEXT_VERSION = "fe1";
/** AES-GCM's nonce length in bytes (96 bits). */
export const FIELD_NONCE_LENGTH = 12;
/** AES-GCM's tag length in bytes. */
export const FIELD_TAG_LENGTH = 16;

const IDENTIFIER = /^[a-z0-9-]{1,32}$/;
const OTHER_VERSION = /^fe[0-9]+$/;

function formatError(): FieldEncryptionError {
  return new FieldEncryptionError(
    "format",
    "The value is not a field ciphertext (fe1.<key identifier>.<nonce>.<ciphertext and tag>)",
  );
}

/**
 * The text form of a field ciphertext: `fe1.<key identifier>.<nonce>.<ciphertext and tag>`, base64url without
 * padding.
 *
 * @example
 * formatFieldCiphertext({ keyIdentifier: "2026-12", nonce, sealed }); // "fe1.2026-12.….…"
 */
export function formatFieldCiphertext({ keyIdentifier, nonce, sealed }: FieldCiphertextParts): string {
  return `${FIELD_CIPHERTEXT_VERSION}.${keyIdentifier}.${encodeBase64Url(nonce)}.${encodeBase64Url(sealed)}`;
}

/**
 * The parts of a field ciphertext, checked: version `fe1` (another `fe<number>` is a `version` error), a key
 * identifier, a 12-byte nonce and at least a 16-byte tag, in canonical base64url (anything else is a `format`
 * error). Errors never repeat the text.
 *
 * @example
 * parseFieldCiphertext(ciphertext).keyIdentifier; // "2026-12"
 */
export function parseFieldCiphertext(text: string): FieldCiphertextParts {
  const parts = text.split(".");
  const [version, keyIdentifier, nonceText, sealedText] = parts;
  if (version !== FIELD_CIPHERTEXT_VERSION && OTHER_VERSION.test(version as string))
    throw new FieldEncryptionError("version", "The field ciphertext is of a format version this library does not know");
  if (parts.length !== 4 || version !== FIELD_CIPHERTEXT_VERSION || !IDENTIFIER.test(keyIdentifier as string))
    throw formatError();
  let nonce: Uint8Array;
  let sealed: Uint8Array;
  try {
    nonce = decodeBase64Url(nonceText as string);
    sealed = decodeBase64Url(sealedText as string);
  } catch {
    throw formatError();
  }
  if (nonce.length !== FIELD_NONCE_LENGTH || sealed.length < FIELD_TAG_LENGTH) throw formatError();
  return { keyIdentifier: keyIdentifier as string, nonce, sealed };
}

/**
 * AES-GCM's associated data for a value: `sharadox-field/v1|<column>|<row or empty>`, so a ciphertext opens only in
 * its own column (and its own row, when bound to one).
 *
 * @example
 * fieldAssociatedData("account.email.address", accountId);
 */
export function fieldAssociatedData(column: FieldColumn, row = ""): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`sharadox-field/v1|${column}|${row}`);
}
