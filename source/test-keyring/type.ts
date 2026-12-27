/** The identifiers of the test keys. */
export type TestFieldKeyIdentifier = "test-current" | "test-old" | "test-other";

/** Which test keyring {@link createTestFieldKeyring} makes. */
export interface TestFieldKeyringOptions {
  /** The key put first (current); the default is `test-current`, followed by `test-old`. */
  current?: "test-current" | "test-old";
  /** A keyring holding only this key. */
  only?: TestFieldKeyIdentifier;
}
