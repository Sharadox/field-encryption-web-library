import type { FieldColumn } from "@sharadox/field-encryption-web-library/field-column/type";

/** One master key: its identifier (written in every ciphertext) and its 32 random bytes as base64url. */
export interface FieldKeyInput {
  /** Lowercase letters, digits and hyphens, 1 to 32 characters, for example `2026-12`. Never reused for another key. */
  identifier: string;
  /** 32 random bytes as base64url without padding (43 characters), from {@link createFieldKey}. */
  key: string;
}

/** What {@link createFieldKeyring} takes. */
export interface FieldKeyringInput {
  /** The master keys, the current one (that new values are encrypted under) first, then the older ones still read. */
  keys: readonly FieldKeyInput[];
  /** The blind-index key: 32 random bytes as base64url, different from every master key. */
  indexKey: string;
}

/**
 * The keys of one project and environment. Key material lives only inside it (in closures and non-extractable
 * CryptoKeys): printing or serializing a keyring shows its identifiers alone.
 */
export interface FieldKeyring {
  /** The identifier new values are encrypted under (the first key). */
  readonly currentKeyIdentifier: string;
  /** Every key's identifier, the current one first. */
  readonly keyIdentifiers: readonly string[];
  /** Whether the keyring holds the key with this identifier. */
  hasKey(identifier: string): boolean;
  /** The column's AES-256-GCM data key under a master key (the current one by default), derived once and cached. */
  encryptionKey(column: FieldColumn, identifier?: string): Promise<CryptoKey>;
  /** The column's HMAC-SHA-256 blind-index key, derived once and cached. */
  indexKey(column: FieldColumn): Promise<CryptoKey>;
  /** The identifiers only. */
  toJSON(): { currentKeyIdentifier: string; keyIdentifiers: string[] };
}

/** Where {@link readFieldKeyring} reads its two variables. */
export type FieldKeyringEnvironment = Record<string, string | undefined>;
