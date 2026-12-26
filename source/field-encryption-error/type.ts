/**
 * What went wrong, so callers can tell the cases apart without reading messages:
 *
 * - `keyring`: a key list or index key that is missing, malformed, the wrong length or repeated;
 * - `column`: a column name that is not `<schema>.<table>.<column>` in snake case;
 * - `format`: a value that is not a field ciphertext at all;
 * - `version`: a field ciphertext of a format version this library does not know;
 * - `key-identifier`: a ciphertext under a key the keyring does not hold;
 * - `authentication`: a ciphertext that does not open: a wrong key, column or row, or a changed byte;
 * - `registry`: a field registry entry that is malformed, repeated or missing;
 * - `migration`: a column migration that cannot start (a missing or existing column, an unsupported type);
 * - `verification`: a column migration whose values did not all read back exactly (nothing is kept).
 */
export type FieldEncryptionErrorCode =
  | "keyring"
  | "column"
  | "format"
  | "version"
  | "key-identifier"
  | "authentication"
  | "registry"
  | "migration"
  | "verification";
