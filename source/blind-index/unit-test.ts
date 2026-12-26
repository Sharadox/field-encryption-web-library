import { expect, test } from "vitest";
import { blindIndex, normalizeIndexValue } from "@sharadox/field-encryption-web-library/blind-index";
import { createFieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring";
import { isFieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";
import { createTestFieldKeyring } from "@sharadox/field-encryption-web-library/test-keyring";

// Made once with node:crypto (hkdfSync, createHmac), independently of this library: index key bytes 0x20…0x3f.
const VECTOR_KEYRING = createFieldKeyring({
  keys: [{ identifier: "vector", key: "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8" }],
  indexKey: "ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8",
});

const keyring = createTestFieldKeyring();
const column = "account.email.address";

test("matches the fixed vector of an independent implementation", async () => {
  expect(await blindIndex(VECTOR_KEYRING, { column, value: " Ana@Example.COM ", normalize: "lowercase" })).toBe(
    "W7RKHgzEGjVtxuvAQcUouc3AOO4r3K7rCDdeXB6zqz4",
  );
  expect(await blindIndex(VECTOR_KEYRING, { column, value: "ana@example.com" })).toBe(
    "W7RKHgzEGjVtxuvAQcUouc3AOO4r3K7rCDdeXB6zqz4",
  );
});

test("equal values give equal indexes; anything else differs", async () => {
  const index = await blindIndex(keyring, { column, value: "ana@example.com" });
  expect(index).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(await blindIndex(keyring, { column, value: "ana@example.com" })).toBe(index);
  expect(await blindIndex(keyring, { column, value: "Ana@example.com" })).not.toBe(index);
  expect(await blindIndex(keyring, { column: "account.identifier.value", value: "ana@example.com" })).not.toBe(index);
  expect(await blindIndex(createTestFieldKeyring({ current: "test-old" }), { column, value: "ana@example.com" })).toBe(
    index,
  );
});

test("lowercase normalizing trims, lowercases and composes (NFC); exact keeps every character", async () => {
  expect(normalizeIndexValue("  ANA@Example.com\n", "lowercase")).toBe("ana@example.com");
  expect(normalizeIndexValue("Jose\u0301", "lowercase")).toBe("josé");
  expect(normalizeIndexValue(" Ana ", "exact")).toBe(" Ana ");
  expect(await blindIndex(keyring, { column, value: "JOSE\u0301", normalize: "lowercase" })).toBe(
    await blindIndex(keyring, { column, value: "josé" }),
  );
  expect(await blindIndex(keyring, { column, value: " ana ", normalize: "exact" })).not.toBe(
    await blindIndex(keyring, { column, value: "ana" }),
  );
});

test("refuses a malformed column", async () => {
  await expect(blindIndex(keyring, { column: "bad", value: "x" })).rejects.toSatisfy((error) =>
    isFieldEncryptionError(error, "column"),
  );
});
