import { expect, test } from "vitest";
import { createTestFieldKeyring, TEST_FIELD_KEYS } from "@sharadox/field-encryption-web-library/test-keyring";

test("makes a fixed keyring for tests, current key first", () => {
  expect(createTestFieldKeyring().keyIdentifiers).toEqual(["test-current", "test-old"]);
  expect(createTestFieldKeyring({ current: "test-old" }).keyIdentifiers).toEqual(["test-old", "test-current"]);
  expect(createTestFieldKeyring({ only: "test-old" }).keyIdentifiers).toEqual(["test-old"]);
  expect(Object.keys(TEST_FIELD_KEYS)).toEqual(["test-current", "test-old", "test-other"]);
});
