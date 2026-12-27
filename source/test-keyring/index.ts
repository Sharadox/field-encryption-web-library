import { encodeBase64Url } from "@sharadox/field-encryption-web-library/base-64-url";
import { createFieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring";
import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import type {
  TestFieldKeyIdentifier,
  TestFieldKeyringOptions,
} from "@sharadox/field-encryption-web-library/test-keyring/type";

const fixed = (byte: number) => encodeBase64Url(new Uint8Array(32).fill(byte));

/** Fixed, public keys for tests only: never use them for real data. */
export const TEST_FIELD_KEYS: Readonly<Record<TestFieldKeyIdentifier, string>> = {
  "test-current": fixed(0x11),
  "test-old": fixed(0x22),
  "test-other": fixed(0x33),
};

/** A fixed, public index key for tests only. */
export const TEST_FIELD_INDEX_KEY = fixed(0x44);

/**
 * A keyring of fixed, public keys, for tests (this library's and applications'): `test-current` then `test-old` by
 * default. Never for real data.
 *
 * @example
 * const keyring = createTestFieldKeyring();
 * const rotated = createTestFieldKeyring({ current: "test-old" });
 */
export function createTestFieldKeyring({ current = "test-current", only }: TestFieldKeyringOptions = {}): FieldKeyring {
  const order: TestFieldKeyIdentifier[] = only
    ? [only]
    : current === "test-current"
      ? ["test-current", "test-old"]
      : ["test-old", "test-current"];
  return createFieldKeyring({
    keys: order.map((identifier) => ({ identifier, key: TEST_FIELD_KEYS[identifier] })),
    indexKey: TEST_FIELD_INDEX_KEY,
  });
}
