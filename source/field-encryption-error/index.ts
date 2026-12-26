import type { FieldEncryptionErrorCode } from "@sharadox/field-encryption-web-library/field-encryption-error/type";

/**
 * Every error this library throws. Its message names what went wrong and where (a column, a key identifier, a
 * count), never a key, a value or a ciphertext.
 *
 * @example
 * try {
 *   await decryptField(keyring, { column: "account.email.address", ciphertext });
 * } catch (error) {
 *   if (error instanceof FieldEncryptionError && error.code === "authentication") console.error(error.message);
 * }
 */
export class FieldEncryptionError extends Error {
  /** What went wrong. */
  readonly code: FieldEncryptionErrorCode;

  constructor(code: FieldEncryptionErrorCode, message: string) {
    super(message);
    this.name = "FieldEncryptionError";
    this.code = code;
  }
}

/**
 * Whether something thrown is a {@link FieldEncryptionError}, of the given code when one is given.
 *
 * @example
 * if (isFieldEncryptionError(error, "key-identifier")) console.error("Restore the old key first");
 */
export function isFieldEncryptionError(error: unknown, code?: FieldEncryptionErrorCode): error is FieldEncryptionError {
  return error instanceof FieldEncryptionError && (code === undefined || error.code === code);
}
