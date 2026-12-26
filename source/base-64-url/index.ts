import type { Base64Url } from "@sharadox/field-encryption-web-library/base-64-url/type";

const ALPHABET = /^[A-Za-z0-9_-]*$/;

/**
 * Bytes as base64url (RFC 4648 section 5) without padding, the text form of every key, nonce and ciphertext here.
 *
 * @example
 * encodeBase64Url(new Uint8Array([0xfb, 0xff, 0xfe])); // "-__-"
 */
export function encodeBase64Url(bytes: Uint8Array): Base64Url {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/**
 * The bytes of base64url text without padding. Only the canonical form is accepted (no padding, no `+` or `/`, no
 * spare bits set), so each byte string has exactly one text: a changed character is never silently ignored. The
 * error never repeats the text.
 *
 * @example
 * decodeBase64Url("-__-"); // Uint8Array [0xfb, 0xff, 0xfe]
 */
export function decodeBase64Url(text: Base64Url): Uint8Array {
  if (!ALPHABET.test(text) || text.length % 4 === 1) throw new Error("The text is not base64url");
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  if (encodeBase64Url(bytes) !== text) throw new Error("The text is not base64url (it is not in its canonical form)");
  return bytes;
}
