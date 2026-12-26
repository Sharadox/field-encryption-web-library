import { decodeBase64Url, encodeBase64Url } from "@sharadox/field-encryption-web-library/base-64-url";
import { checkFieldColumn } from "@sharadox/field-encryption-web-library/field-column";
import { FieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";
import { deriveBytes, importEncryptionKey, importIndexKey } from "@sharadox/field-encryption-web-library/key-derive";
import type {
  FieldKeyInput,
  FieldKeyring,
  FieldKeyringEnvironment,
  FieldKeyringInput,
} from "@sharadox/field-encryption-web-library/field-keyring/type";

const IDENTIFIER = /^[a-z0-9-]{1,32}$/;
const KEY_LENGTH = 32;

/** The HKDF info of a column's data key. */
export const FIELD_ENCRYPTION_KEY_INFO = "sharadox-field/v1|";
/** The HKDF info of a column's blind-index key. */
export const FIELD_INDEX_KEY_INFO = "sharadox-field-index/v1|";

function keyringError(message: string): FieldEncryptionError {
  return new FieldEncryptionError("keyring", message);
}

/** The 32 bytes of a key, or undefined when it is not exactly that. */
function keyBytes(text: string): Uint8Array | undefined {
  try {
    const bytes = decodeBase64Url(text);
    return bytes.length === KEY_LENGTH ? bytes : undefined;
  } catch {
    return undefined;
  }
}

function sameBytes(first: Uint8Array, second: Uint8Array): boolean {
  return first.every((byte, index) => byte === second[index]);
}

/**
 * A keyring from master keys (the current one first) and a blind-index key. Refuses an empty list, an identifier
 * that is not 1 to 32 lowercase letters, digits or hyphens, a repeated identifier or key, a key that is not exactly
 * 32 bytes of base64url, and an index key equal to a master key. Errors name a key's position and identifier, never
 * its material.
 *
 * @example
 * const keyring = createFieldKeyring({
 *   keys: [{ identifier: "2026-12", key: "…43 characters…" }],
 *   indexKey: "…43 characters…",
 * });
 */
export function createFieldKeyring({ keys, indexKey }: FieldKeyringInput): FieldKeyring {
  if (keys.length === 0) throw keyringError("The keyring needs at least one master key");
  const masters = new Map<string, Uint8Array>();
  keys.forEach(({ identifier, key }: FieldKeyInput, position) => {
    const name = `key ${position + 1}`;
    if (!IDENTIFIER.test(identifier))
      throw keyringError(`The identifier of ${name} is not 1 to 32 lowercase letters, digits or hyphens`);
    if (masters.has(identifier)) throw keyringError(`The key identifier "${identifier}" appears twice`);
    const bytes = keyBytes(key);
    if (!bytes) throw keyringError(`The master ${name} ("${identifier}") is not 32 bytes of base64url`);
    if ([...masters.values()].some((other) => sameBytes(other, bytes)))
      throw keyringError(`The master ${name} ("${identifier}") is the same key as an earlier one`);
    masters.set(identifier, bytes);
  });
  const index = keyBytes(indexKey);
  if (!index) throw keyringError("The index key is not 32 bytes of base64url");
  if ([...masters.values()].some((master) => sameBytes(master, index)))
    throw keyringError("The index key must differ from every master key");

  const identifiers = [...masters.keys()];
  const [currentKeyIdentifier] = identifiers as [string];
  const cache = new Map<string, Promise<CryptoKey>>();
  const cached = (name: string, make: () => Promise<CryptoKey>): Promise<CryptoKey> => {
    let key = cache.get(name);
    if (!key) cache.set(name, (key = make()));
    return key;
  };

  return {
    currentKeyIdentifier,
    keyIdentifiers: identifiers,
    hasKey: (identifier) => masters.has(identifier),
    async encryptionKey(column, identifier = currentKeyIdentifier) {
      checkFieldColumn(column);
      const master = masters.get(identifier);
      if (!master)
        throw new FieldEncryptionError(
          "key-identifier",
          `The keyring holds no key with the identifier "${identifier}"`,
        );
      return cached(`encryption|${identifier}|${column}`, async () =>
        importEncryptionKey(
          await deriveBytes(master, { info: FIELD_ENCRYPTION_KEY_INFO + column, length: KEY_LENGTH }),
        ),
      );
    },
    async indexKey(column) {
      checkFieldColumn(column);
      return cached(`index|${column}`, async () =>
        importIndexKey(await deriveBytes(index, { info: FIELD_INDEX_KEY_INFO + column, length: KEY_LENGTH })),
      );
    },
    toJSON: () => ({ currentKeyIdentifier, keyIdentifiers: [...identifiers] }),
  };
}

function isKeyInput(value: unknown): value is FieldKeyInput {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as FieldKeyInput).identifier === "string" &&
    typeof (value as FieldKeyInput).key === "string"
  );
}

/**
 * The keyring of the environment: `FIELD_ENCRYPTION_KEYS`, a JSON list of `{ "identifier", "key" }` with the
 * current key first, and `FIELD_INDEX_KEY`. Read it on the server only. Errors never repeat the variables' values.
 *
 * @example
 * // FIELD_ENCRYPTION_KEYS='[{"identifier":"2026-12","key":"…"}]' FIELD_INDEX_KEY='…'
 * const keyring = readFieldKeyring();
 */
export function readFieldKeyring(environment: FieldKeyringEnvironment = process.env): FieldKeyring {
  const keysText = environment.FIELD_ENCRYPTION_KEYS;
  if (!keysText) throw keyringError("FIELD_ENCRYPTION_KEYS is not set");
  const indexKey = environment.FIELD_INDEX_KEY;
  if (!indexKey) throw keyringError("FIELD_INDEX_KEY is not set");
  let keys: unknown;
  try {
    keys = JSON.parse(keysText);
  } catch {
    throw keyringError("FIELD_ENCRYPTION_KEYS is not JSON");
  }
  if (!Array.isArray(keys) || !keys.every(isKeyInput))
    throw keyringError('FIELD_ENCRYPTION_KEYS is not a JSON list of { "identifier": text, "key": text }');
  return createFieldKeyring({ keys, indexKey });
}

/**
 * A new random key (32 bytes from WebCrypto's generator, as base64url): a master key or an index key. Record it in
 * the credentials manager before setting it anywhere.
 *
 * @example
 * const key = createFieldKey(); // 43 characters
 */
export function createFieldKey(): string {
  return encodeBase64Url(crypto.getRandomValues(new Uint8Array(KEY_LENGTH)));
}
