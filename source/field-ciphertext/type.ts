/** The parts of a field ciphertext, `fe1.<key identifier>.<nonce>.<ciphertext and tag>`. */
export interface FieldCiphertextParts {
  /** The master key it is under. */
  keyIdentifier: string;
  /** AES-GCM's 96-bit nonce (12 bytes). */
  nonce: Uint8Array;
  /** The ciphertext followed by GCM's 16-byte tag. */
  sealed: Uint8Array;
}
