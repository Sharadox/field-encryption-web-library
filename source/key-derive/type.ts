/** What {@link deriveBytes} derives. */
export interface DeriveBytesOptions {
  /** HKDF's salt; empty when left out (our keys are already uniformly random). */
  salt?: Uint8Array;
  /** HKDF's info: what the key is for. A text is taken as its UTF-8 bytes. */
  info: string | Uint8Array;
  /** How many bytes to derive. */
  length: number;
}
